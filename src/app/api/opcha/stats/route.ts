// OP CHA — aggregate dashboards (module 2-d). One route, two scopes:
//   GET /api/opcha/stats?scope=tasks&date=YYYY-MM-DD  -> task dashboard
//   GET /api/opcha/stats?scope=leads&date=YYYY-MM-DD  -> lead dashboard
// Roles: admin / viewer / ops. All day windows are Asia/Dhaka (spec §12).
import { db } from "@/lib/db";
import { ApiError, fail, ok } from "@/lib/opcha/http";
import { requireUser } from "@/lib/opcha/auth";
import { addDays, dhakaDateTime, dhakaToday, isValidDateStr } from "@/lib/opcha/time";
import { LEAD_STAGES, FINAL_STAGES } from "@/lib/opcha/types";

export async function GET(req: Request) {
  try {
    await requireUser(["admin", "viewer", "ops"]);
    const url = new URL(req.url);
    const scope = url.searchParams.get("scope") ?? "tasks";
    const date = url.searchParams.get("date") ?? dhakaToday();
    if (!isValidDateStr(date)) throw new ApiError(400, "invalid_date");
    if (scope !== "tasks" && scope !== "leads") throw new ApiError(400, "invalid_scope");
    return scope === "tasks" ? ok(await taskDashboard(date)) : ok(await leadDashboard(date));
  } catch (e) {
    return fail(e);
  }
}

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((100 * part) / whole) : 0;
}

/* ---------------- scope=tasks ---------------- */

async function taskDashboard(date: string) {
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const [members, tasks, logs] = await Promise.all([
    db.opUser.findMany({
      where: { role: "member", active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.opTask.findMany({
      where: { date: { gte: weekDays[0], lte: date } },
      select: { assigneeId: true, date: true, status: true, failReason: true },
    }),
    db.opDailyLog.findMany({
      where: { date: { gte: weekDays[0], lte: date } },
      select: {
        userId: true,
        date: true,
        morningAt: true,
        eveningAt: true,
        morningLate: true,
        eveningLate: true,
      },
    }),
  ]);

  const dayTasks = tasks.filter((t) => t.date === date);
  const memberRows = members.map((m) => {
    const mine = dayTasks.filter((t) => t.assigneeId === m.id);
    const counts = {
      planned: mine.filter((t) => t.status === "planned").length,
      done: mine.filter((t) => t.status === "done").length,
      partial: mine.filter((t) => t.status === "partial").length,
      not_done: mine.filter((t) => t.status === "not_done").length,
    };
    const log = logs.find((l) => l.userId === m.id && l.date === date) ?? null;
    return {
      userId: m.id,
      name: m.name,
      morningAt: log?.morningAt ? log.morningAt.toISOString() : null,
      eveningAt: log?.eveningAt ? log.eveningAt.toISOString() : null,
      morningLate: log?.morningLate ?? false,
      eveningLate: log?.eveningLate ?? false,
      counts,
      completionPct: pct(counts.done, mine.length),
    };
  });

  const done = dayTasks.filter((t) => t.status === "done").length;
  const partial = dayTasks.filter((t) => t.status === "partial").length;
  const notDone = dayTasks.filter((t) => t.status === "not_done").length;

  const dayLogs = logs.filter((l) => l.date === date);
  const onTimeLogs = dayLogs.filter((l) => !l.morningLate && !l.eveningLate).length;

  const reasonMap = new Map<string, number>();
  for (const t of dayTasks) {
    if (t.failReason) reasonMap.set(t.failReason, (reasonMap.get(t.failReason) ?? 0) + 1);
  }
  const failReasons = [...reasonMap.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([reason, count]) => ({ reason, count }));

  const week = weekDays.map((d) => {
    const dayList = tasks.filter((t) => t.date === d);
    const doneD = dayList.filter((t) => t.status === "done").length;
    return { date: d, tasks: dayList.length, done: doneD, completionPct: pct(doneD, dayList.length) };
  });

  const submissions = members.map((m) => {
    const days: Record<string, { m: 0 | 1 | 2; e: 0 | 1 | 2 }> = {};
    for (const d of weekDays) {
      const log = logs.find((l) => l.userId === m.id && l.date === d);
      days[d] = {
        m: log?.morningAt ? (log.morningLate ? 2 : 1) : 0,
        e: log?.eveningAt ? (log.eveningLate ? 2 : 1) : 0,
      };
    }
    return { userId: m.id, name: m.name, days };
  });

  return {
    date,
    members: memberRows,
    totals: {
      tasks: dayTasks.length,
      done,
      partial,
      notDone,
      completionPct: pct(done, dayTasks.length),
      onTimePct: pct(onTimeLogs, dayLogs.length),
      failReasons,
    },
    week,
    submissions,
  };
}

/* ---------------- scope=leads ---------------- */

async function leadDashboard(date: string) {
  const dayStart = dhakaDateTime(date);
  const dayEnd = dhakaDateTime(addDays(date, 1));
  const tomorrow = addDays(date, 1);

  const [
    totalLeads,
    funnelRows,
    interestRows,
    totalCalls,
    answeredCalls,
    contactedLeads,
    convertedLeads,
    visitsThisWeek,
    noContact,
    leadsByOwner,
    calls,
    sales,
    uploadedToday,
  ] = await Promise.all([
    db.opLead.count(),
    db.opLead.groupBy({ by: ["stage"], _count: { _all: true } }),
    db.opLead.groupBy({ by: ["interest"], _count: { _all: true } }),
    db.opCall.count(),
    db.opCall.count({ where: { outcome: "answered" } }),
    db.opLead.count({ where: { contacted: true } }),
    db.opLead.count({ where: { stage: "converted" } }),
    db.opLead.count({
      where: {
        visitStatus: { in: ["planned", "done"] },
        visitDate: { gte: addDays(date, -6), lte: date },
      },
    }),
    db.opLead.findMany({
      where: {
        stage: { notIn: FINAL_STAGES },
        OR: [{ lastContactAt: { lt: new Date(Date.now() - 3 * 86400000) } }, { lastContactAt: null, contacted: false }],
      },
      orderBy: { lastContactAt: "asc" },
      take: 15,
      select: { id: true, name: true, phone: true, stage: true, interest: true, ownerId: true, lastContactAt: true },
    }),
    db.opLead.groupBy({ by: ["ownerId"], _count: { _all: true } }),
    db.opCall.findMany({
      where: { at: { gte: dayStart, lt: dayEnd } },
      select: { byId: true, leadId: true, outcome: true },
    }),
    db.opUser.findMany({
      where: { role: "sales", active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.opLead.count({ where: { createdAt: { gte: dayStart, lt: dayEnd } } }),
  ]);

  const funnel = LEAD_STAGES.map((stage) => ({
    stage,
    count: funnelRows.find((r) => r.stage === stage)?._count._all ?? 0,
  }));

  const interestOf = (key: string | null) => key ?? "unknown";
  const interest = ["hot", "warm", "cold", "none", "unknown"].map((key) => ({
    interest: key,
    count: interestRows.filter((r) => interestOf(r.interest) === key).reduce((a, r) => a + r._count._all, 0),
  }));

  const perSales = await Promise.all(
    sales.map(async (u) => {
      const conducted = new Set(calls.filter((c) => c.byId === u.id).map((c) => c.leadId));
      const answeredSet = new Set(
        calls.filter((c) => c.byId === u.id && c.outcome === "answered").map((c) => c.leadId)
      );
      const [overdueFollowUps, visitsTomorrow] = await Promise.all([
        db.opLead.count({
          where: { ownerId: u.id, nextFollowUpAt: { lt: dayStart }, stage: { notIn: FINAL_STAGES } },
        }),
        db.opLead.count({
          where: {
            visitDate: tomorrow,
            visitStatus: "planned",
            OR: [{ visitHostId: u.id }, { visitHostId: null, ownerId: u.id }],
          },
        }),
      ]);
      return {
        userId: u.id,
        name: u.name,
        leads: leadsByOwner.find((r) => r.ownerId === u.id)?._count._all ?? 0,
        callsToday: conducted.size,
        answeredToday: answeredSet.size,
        overdueFollowUps,
        visitsTomorrow,
      };
    })
  );

  return {
    funnel,
    interest,
    rates: {
      answerRate: pct(answeredCalls, totalCalls),
      contactRate: pct(contactedLeads, totalLeads),
      conversionRate: pct(convertedLeads, totalLeads),
      visitsThisWeek,
      noContact3Days: noContact.map((l) => ({
        lead: {
          id: l.id,
          name: l.name,
          phone: l.phone,
          stage: l.stage,
          interest: l.interest,
          ownerId: l.ownerId,
        },
        lastContactAt: l.lastContactAt ? l.lastContactAt.toISOString() : null,
      })),
    },
    perSales,
    uploadedToday,
  };
}
