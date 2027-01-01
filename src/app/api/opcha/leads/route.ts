// OP CHA — GET /api/opcha/leads: the daily-focus lead list. Filters come in
// three layers on top of the role scope (reps: own leads only; admin: all):
//   1. the daily-focus dimensions — followup window (today / overdue /
//      tomorrow / this week / custom, Asia/Dhaka on the server) and
//      assigned=today;
//   2. the compact toolbar — search (name or phone), stage, owner (admin);
//   3. the "More" extras kept for deep links — interest / call outcome /
//      priority / wasted.
// Ordering follows the active dimension: any follow-up window sorts by
// nextFollowUpAt asc (most overdue first, then by time); assigned=today sorts
// by assignedAt asc (first assigned, first worked); otherwise the default
// book order (priority, then recent activity). The KPI counts come from
// GET /leads/summary, which shares the same WHERE builders.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { serializeLead } from "@/lib/opcha/serialize";
import {
  assignedTodayWhere,
  FOLLOWUP_MODES,
  followUpWhere,
  notClosedWhere,
  visibleScopeWhere,
} from "@/lib/opcha/lead-queries";
import { CALL_OUTCOMES, INTERESTS, LEAD_STAGES, PAGE_SIZE } from "@/lib/opcha/types";
import type { Prisma } from "@prisma/client";
import { isValidDateStr } from "@/lib/opcha/time";

export async function GET(req: Request) {
  try {
    const me = await requireUser(["admin", "sales"]);
    const url = new URL(req.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const stage = url.searchParams.get("stage") ?? "";
    const interest = url.searchParams.get("interest") ?? "";
    const outcome = url.searchParams.get("outcome") ?? "";
    const overdue = url.searchParams.get("overdue") === "1";
    const priorityOnly = url.searchParams.get("priority") === "1";
    const wastedOnly = url.searchParams.get("wasted") === "1";
    const owner = url.searchParams.get("owner")?.trim() ?? "";
    const assigned = url.searchParams.get("assigned") ?? "";
    const followup = url.searchParams.get("followup") ?? "";
    const fuFrom = url.searchParams.get("fuFrom") ?? "";
    const fuTo = url.searchParams.get("fuTo") ?? "";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);

    const and: Prisma.OpLeadWhereInput[] = [visibleScopeWhere(me)];

    if (q) and.push({ OR: [{ name: { contains: q } }, { phone: { contains: q } }] });
    // Operation lead drilling into one salesperson's book (admin only).
    if (owner && me.role === "admin") {
      and.push(owner === "none" ? { ownerId: null } : { ownerId: owner });
    }
    if ((LEAD_STAGES as readonly string[]).includes(stage)) and.push({ stage });
    if ((INTERESTS as readonly string[]).includes(interest)) and.push({ interest });
    if ((CALL_OUTCOMES as readonly string[]).includes(outcome)) and.push({ lastCallOutcome: outcome });
    if (overdue) {
      // legacy deep-link flag (admin dashboard) — same meaning as the
      // followup=overdue window
      and.push(followUpWhere("overdue")!);
      and.push(notClosedWhere());
    }
    if (priorityOnly) and.push({ priority: true });
    if (wastedOnly) and.push({ wasted: true });

    let followupActive = false;
    if ((FOLLOWUP_MODES as readonly string[]).includes(followup)) {
      const fu = followUpWhere(followup as "today", fuFrom, fuTo);
      if (fu) {
        and.push(fu);
        // follow-up windows are work queues: closed leads drop out
        and.push(notClosedWhere());
        followupActive = true;
      }
    }
    let assignedActive = false;
    if (assigned === "today") {
      and.push(assignedTodayWhere());
      assignedActive = true;
    }
    const where: Prisma.OpLeadWhereInput = { AND: and };

    // Tab-aware ordering: follow-up view = most overdue first, then by time;
    // new-today view = first assigned first; default = priority then recency.
    const orderBy: Prisma.OpLeadOrderByWithRelationInput[] = followupActive
      ? [{ nextFollowUpAt: "asc" }]
      : assignedActive
        ? [{ assignedAt: "asc" }]
        : [{ priority: "desc" }, { updatedAt: "desc" }];

    const [rows, total] = await Promise.all([
      db.opLead.findMany({
        where,
        orderBy,
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      db.opLead.count({ where }),
    ]);
    const names = await usersLite();
    return ok({
      items: rows.map((r) => serializeLead(r, names)),
      total,
      page,
      pageSize: PAGE_SIZE,
    });
  } catch (e) {
    return fail(e);
  }
}
