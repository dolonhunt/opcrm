// OP CHA — GET /api/opcha/daily/overview?date=YYYY-MM-DD&withUsers=1
// (admin / ops / viewer). One row per active member plus anyone with tasks or
// a log that day: morning/evening submission times, late flags, status counts
// and a completion percentage (done + 0.5*partial over total, rounded).
// withUsers=1 (admin only) also returns all active users for pickers.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { dhakaToday, isValidDateStr } from "@/lib/opcha/time";
import type { Role, UserLite } from "@/lib/opcha/types";

export async function GET(req: Request) {
  try {
    const me = await requireUser(["admin", "ops", "viewer"]);
    const url = new URL(req.url);
    const dateParam = url.searchParams.get("date");
    const date = isValidDateStr(dateParam) ? dateParam : dhakaToday();
    const withUsers = url.searchParams.get("withUsers") === "1";

    const [lite, logs, tasks] = await Promise.all([
      usersLite(),
      db.opDailyLog.findMany({ where: { date } }),
      db.opTask.findMany({ where: { date } }),
    ]);

    const byUser = new Map<string, { planned: number; done: number; partial: number; not_done: number }>();
    for (const t of tasks) {
      const c = byUser.get(t.assigneeId) ?? { planned: 0, done: 0, partial: 0, not_done: 0 };
      if (t.status === "planned") c.planned += 1;
      else if (t.status === "done") c.done += 1;
      else if (t.status === "partial") c.partial += 1;
      else c.not_done += 1;
      byUser.set(t.assigneeId, c);
    }
    const logByUser = new Map(logs.map((l) => [l.userId, l]));

    const rowIds = new Set<string>();
    for (const [id, u] of lite) if (u.role === "member") rowIds.add(id);
    for (const l of logs) rowIds.add(l.userId);
    for (const t of tasks) rowIds.add(t.assigneeId);

    const rows = Array.from(rowIds)
      .map((userId) => {
        const u = lite.get(userId);
        const log = logByUser.get(userId);
        const counts = byUser.get(userId) ?? { planned: 0, done: 0, partial: 0, not_done: 0 };
        const total = counts.planned + counts.done + counts.partial + counts.not_done;
        const completionPct =
          total === 0 ? 0 : Math.min(100, Math.round(((counts.done + 0.5 * counts.partial) / total) * 100));
        return {
          userId,
          name: u?.name ?? `#${userId.slice(-4)}`,
          role: (u?.role ?? "member") as Role,
          morningAt: log?.morningAt ? log.morningAt.toISOString() : null,
          eveningAt: log?.eveningAt ? log.eveningAt.toISOString() : null,
          morningLate: log?.morningLate ?? false,
          eveningLate: log?.eveningLate ?? false,
          counts,
          completionPct,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const payload: {
      date: string;
      rows: typeof rows;
      users?: UserLite[];
    } = { date, rows };

    if (withUsers && me.role === "admin") {
      payload.users = Array.from(lite.entries()).map(([id, u]) => ({ id, name: u.name, role: u.role as Role }));
    }

    return ok(payload);
  } catch (e) {
    return fail(e);
  }
}
