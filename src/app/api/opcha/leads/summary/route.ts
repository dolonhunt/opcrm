// OP CHA — GET /api/opcha/leads/summary: the four daily-focus KPI counts for
// the signed-in user and role, used by the Leads header cards:
//   todayAssigned — assignedAt inside today's Asia/Dhaka window (role scope)
//   total         — every lead visible to the current user
//   followupsToday— nextFollowUpAt inside today (not closed)
//   overdue       — nextFollowUpAt before the start of today (not closed)
// Counts are built from the same shared WHERE builders as the list endpoint
// (lib/opcha/lead-queries.ts), so a card click always shows matching rows.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { assignedTodayWhere, followUpWhere, notClosedWhere, visibleScopeWhere } from "@/lib/opcha/lead-queries";

export async function GET() {
  try {
    const me = await requireUser(["admin", "sales"]);
    const scope = visibleScopeWhere(me);
    const [todayAssigned, total, followupsToday, overdue] = await Promise.all([
      db.opLead.count({ where: { AND: [scope, assignedTodayWhere()] } }),
      db.opLead.count({ where: { AND: [scope] } }),
      db.opLead.count({
        where: { AND: [scope, followUpWhere("today")!, notClosedWhere()] },
      }),
      db.opLead.count({
        where: { AND: [scope, followUpWhere("overdue")!, notClosedWhere()] },
      }),
    ]);
    return ok({ todayAssigned, total, followupsToday, overdue });
  } catch (e) {
    return fail(e);
  }
}
