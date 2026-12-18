// OP CHA — POST /api/opcha/daily/evening
// Submit the evening update: per-task status/progress/note/failure reason
// (failReason + failNote ≤140 chars are MANDATORY for partial / not_done),
// unplanned extra tasks, the next-day plan and an optional day summary.
// Upserts OpDailyLog with eveningAt + late flag (after 19:30 Dhaka) and
// returns the refreshed today bundle.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { addDays, dhakaToday, dhakaMinutes, EVENING_CUTOFF_MIN } from "@/lib/opcha/time";
import { FAIL_REASONS } from "@/lib/opcha/types";
import type { DailyLog, FailReason, NextDayPlanItem, Task, TaskSource, TaskStatus } from "@/lib/opcha/types";
import { z } from "zod";

const Body = z.object({
  updates: z
    .array(
      z.object({
        taskId: z.string().min(1),
        status: z.enum(["done", "partial", "not_done"]),
        progress: z.number().int().min(0).max(100).optional(),
        note: z.string().max(500).optional(),
        failReason: z.string().optional(),
        failNote: z.string().optional(),
      })
    )
    .max(100),
  extras: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        priority: z.number().int().min(1).max(4),
      })
    )
    .max(50),
  nextDayPlan: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        priority: z.number().int().min(1).max(4),
      })
    )
    .max(50),
  summary: z.string().max(2000).optional(),
});

function taskOut(t: {
  id: string;
  title: string;
  description: string | null;
  assigneeId: string;
  assignedById: string | null;
  source: string;
  priority: number;
  dueDate: string | null;
  date: string;
  category: string;
  status: string;
  progress: number;
  note: string | null;
  failReason: string | null;
  failNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}): Task {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    assigneeId: t.assigneeId,
    assignedById: t.assignedById,
    source: t.source as TaskSource,
    priority: t.priority,
    dueDate: t.dueDate,
    date: t.date,
    category: t.category,
    status: t.status as TaskStatus,
    progress: t.progress,
    note: t.note,
    failReason: t.failReason as FailReason | null,
    failNote: t.failNote,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

function planItems(json: string): NextDayPlanItem[] {
  try {
    const raw = JSON.parse(json) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((it): it is { title?: unknown; priority?: unknown } => typeof it === "object" && it !== null)
      .map((it) => ({
        title: String(it.title ?? ""),
        priority: Number(it.priority) >= 1 && Number(it.priority) <= 4 ? Number(it.priority) : 3,
      }))
      .filter((it) => it.title.length > 0);
  } catch {
    return [];
  }
}

function logOut(l: {
  id: string;
  userId: string;
  date: string;
  morningAt: Date | null;
  eveningAt: Date | null;
  morningLate: boolean;
  eveningLate: boolean;
  nextDayPlan: string;
  summary: string | null;
}): DailyLog {
  return {
    id: l.id,
    userId: l.userId,
    date: l.date,
    morningAt: l.morningAt ? l.morningAt.toISOString() : null,
    eveningAt: l.eveningAt ? l.eveningAt.toISOString() : null,
    morningLate: l.morningLate,
    eveningLate: l.eveningLate,
    nextDayPlan: planItems(l.nextDayPlan),
    summary: l.summary,
  };
}

async function todayBundle(userId: string): Promise<{
  date: string;
  log: DailyLog | null;
  tasks: Task[];
  yesterdayPlan: NextDayPlanItem[];
}> {
  const date = dhakaToday();
  const [log, yesterdayLog, tasks] = await Promise.all([
    db.opDailyLog.findUnique({ where: { userId_date: { userId, date } } }),
    db.opDailyLog.findUnique({ where: { userId_date: { userId, date: addDays(date, -1) } } }),
    db.opTask.findMany({
      where: { assigneeId: userId, date },
      orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    }),
  ]);
  return {
    date,
    log: log ? logOut(log) : null,
    tasks: tasks.map(taskOut),
    yesterdayPlan: yesterdayLog ? planItems(yesterdayLog.nextDayPlan) : [],
  };
}

export async function POST(req: Request) {
  try {
    const me = await requireUser();
    const body = Body.parse(await readJson(req));
    const date = dhakaToday();
    const now = new Date();
    const eveningLate = dhakaMinutes() > EVENING_CUTOFF_MIN;

    /* ---- validation ---- */
    const ids = body.updates.map((u) => u.taskId);
    if (new Set(ids).size !== ids.length) throw new ApiError(422, "invalid");

    for (const u of body.updates) {
      const note = (u.failNote ?? "").trim();
      if (u.status === "partial" || u.status === "not_done") {
        const reason = (u.failReason ?? "").trim();
        const validReason = (FAIL_REASONS as string[]).includes(reason);
        if (!validReason || !note || note.length > 140) {
          throw new ApiError(422, "fail_reason_required");
        }
      }
    }

    const mine = ids.length
      ? await db.opTask.findMany({ where: { id: { in: ids }, assigneeId: me.id, date } })
      : [];
    if (mine.length !== ids.length) throw new ApiError(422, "task_mismatch");
    const byId = new Map(mine.map((t) => [t.id, t]));

    const extras = body.extras.map((e) => ({ ...e, title: e.title.trim() })).filter((e) => e.title);
    const nextDayPlan = body.nextDayPlan
      .map((p) => ({ ...p, title: p.title.trim() }))
      .filter((p) => p.title);
    const summary = (body.summary ?? "").trim() || null;

    /* ---- write ---- */
    await db.$transaction(async (tx) => {
      for (const u of body.updates) {
        const task = byId.get(u.taskId)!;
        const progress =
          u.status === "done"
            ? u.progress ?? 100
            : u.status === "not_done"
              ? u.progress ?? 0
              : u.progress ?? task.progress;
        const data: {
          status?: string;
          progress?: number;
          note?: string | null;
          failReason?: string | null;
          failNote?: string | null;
        } = { status: u.status, progress };
        if (u.note !== undefined) data.note = u.note.trim() || null;
        if (u.status === "done") {
          data.failReason = null;
          data.failNote = null;
        } else {
          if (u.failReason !== undefined) data.failReason = u.failReason.trim() || null;
          if (u.failNote !== undefined) data.failNote = u.failNote.trim() || null;
        }
        await tx.opTask.update({ where: { id: u.taskId }, data });
      }

      for (const ex of extras) {
        await tx.opTask.create({
          data: {
            title: ex.title,
            assigneeId: me.id,
            source: "unplanned",
            priority: ex.priority,
            date,
            category: "general",
            status: "planned",
            progress: 0,
          },
        });
      }

      await tx.opDailyLog.upsert({
        where: { userId_date: { userId: me.id, date } },
        create: {
          userId: me.id,
          date,
          eveningAt: now,
          eveningLate,
          nextDayPlan: JSON.stringify(nextDayPlan),
          summary,
        },
        update: {
          eveningAt: now,
          eveningLate,
          nextDayPlan: JSON.stringify(nextDayPlan),
          summary,
        },
      });
    });

    return ok(await todayBundle(me.id));
  } catch (e) {
    return fail(e);
  }
}
