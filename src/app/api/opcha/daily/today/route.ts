// OP CHA — GET /api/opcha/daily/today
// The signed-in user's daily-flow bundle for the current Dhaka day: the daily
// log (may be null), all of the user's tasks for today (any source) and
// yesterday's next-day plan (used to prefill the morning form).
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { addDays, dhakaToday } from "@/lib/opcha/time";
import type { DailyLog, FailReason, NextDayPlanItem, Task, TaskSource, TaskStatus } from "@/lib/opcha/types";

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

export async function GET() {
  try {
    const me = await requireUser();
    return ok(await todayBundle(me.id));
  } catch (e) {
    return fail(e);
  }
}
