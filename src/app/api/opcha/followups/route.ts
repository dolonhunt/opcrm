// OP CHA module 2-b — GET /api/opcha/followups: the sales home bundle for
// the signed-in user: overdue follow-ups (red at top per spec §5), today's
// and tomorrow's planned visits, and quick day stats. Day boundaries are
// Asia/Dhaka day windows via dhakaDateTime()/addDays().
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { serializeLead } from "@/lib/opcha/serialize";
import { FINAL_STAGES } from "@/lib/opcha/types";
import type { Lead } from "@/lib/opcha/types";
import { addDays, dhakaDateTime, dhakaToday } from "@/lib/opcha/time";

export async function GET() {
  try {
    const me = await requireUser(["sales", "admin"]);
    const today = dhakaToday();
    const tomorrow = addDays(today, 1);
    const dayStart = dhakaDateTime(today);
    const dayEnd = dhakaDateTime(tomorrow);
    const now = new Date();

    const overdueWhere = {
      ownerId: me.id,
      nextFollowUpAt: { lt: now },
      stage: { notIn: FINAL_STAGES },
    };
    const visitWhere = (day: string) => ({
      visitDate: day,
      visitStatus: "planned",
      OR: [{ visitHostId: me.id }, { ownerId: me.id }],
    });

    const [overdueRows, todayVisits, tomorrowVisits, myLeads, callsToday, answeredToday, overdueCount] =
      await Promise.all([
        db.opLead.findMany({ where: overdueWhere, orderBy: { nextFollowUpAt: "asc" }, take: 100 }),
        db.opLead.findMany({ where: visitWhere(today), orderBy: { visitTime: "asc" } }),
        db.opLead.findMany({ where: visitWhere(tomorrow), orderBy: { visitTime: "asc" } }),
        db.opLead.count({ where: { ownerId: me.id } }),
        db.opCall.count({ where: { byId: me.id, at: { gte: dayStart, lt: dayEnd } } }),
        db.opCall.count({ where: { byId: me.id, at: { gte: dayStart, lt: dayEnd }, outcome: "answered" } }),
        db.opLead.count({ where: overdueWhere }),
      ]);

    const names = await usersLite();
    return ok({
      overdue: overdueRows.map((l) => ({
        lead: serializeLead(l, names),
        daysOverdue: l.nextFollowUpAt
          ? Math.max(1, Math.ceil((now.getTime() - l.nextFollowUpAt.getTime()) / 86400000))
          : 1,
      })),
      todayVisits: todayVisits.map((l) => serializeLead(l, names)),
      tomorrowVisits: tomorrowVisits.map((l) => serializeLead(l, names)),
      stats: { myLeads, callsToday, answeredToday, overdueCount },
    });
  } catch (e) {
    return fail(e);
  }
}
