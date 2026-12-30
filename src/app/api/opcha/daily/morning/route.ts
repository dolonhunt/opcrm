// OP CHA — POST /api/opcha/daily/morning
// Submit the morning plan: creates one OpTask per item (source "self",
// working day = today, status planned) and upserts the user's OpDailyLog with
// morningAt + late flag (after 10:30 Dhaka). Returns the refreshed today bundle.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { addDays, dhakaToday, dhakaMinutes, MORNING_CUTOFF_MIN } from "@/lib/opcha/time";
import type { DailyLog, FailReason, NextDayPlanItem, Task, TaskSource, TaskStatus } from "@/lib/opcha/types";
import { z } from "zod";

const Body = z.object({
  items: z
    .array(
      z.object({
        title: z.string().min(1).max(200),
        priority: z.number().int().min(1).max(4),
        category: z.string().min(1).max(40).optional(),
      })
    )
    .max(50),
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
    const morningLate = dhakaMinutes() > MORNING_CUTOFF_MIN;

    const items = body.items.map((i) => ({ ...i, title: i.title.trim() }));
    if (items.some((i) => !i.title)) throw new ApiError(422, "invalid");

    await db.$transaction(async (tx) => {
      for (const item of items) {
        await tx.opTask.create({
          data: {
            title: item.title,
            assigneeId: me.id,
            source: "self",
            priority: item.priority,
            date,
            category: item.category ?? "general",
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
          morningAt: now,
          morningLate,
          nextDayPlan: "[]",
        },
        update: { morningAt: now, morningLate },
      });
    });

    return ok(await todayBundle(me.id));
  } catch (e) {
    return fail(e);
  }
}
