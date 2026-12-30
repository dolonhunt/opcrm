// OP CHA — GET /api/opcha/stats: the operation lead's dashboard bundle.
// Everything the admin needs on one screen: whole-book KPIs, the stage
// funnel from first contact to close, per-salesperson performance, and the
// wasted-lead review queue. Admin (operation lead) only.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { ACTIVE_STAGES, FINAL_STAGES, LEAD_STAGES } from "@/lib/opcha/types";
import { addDays, dhakaDateTime, dhakaToday } from "@/lib/opcha/time";

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((100 * part) / whole) : 0;
}

export async function GET() {
  try {
    await requireUser(["admin"]);
    const today = dhakaToday();
    const dayStart = dhakaDateTime(today);
    const dayEnd = dhakaDateTime(addDays(today, 1));
    const now = new Date();
    const weekAgo = dhakaDateTime(addDays(today, -6));

    const [
      funnelRows,
      totalLeads,
      newCount,
      activeCount,
      convertedCount,
      lostCount,
      priorityCount,
      unassignedCount,
      overdueCount,
      wastedPendingCount,
      wastedConfirmedCount,
      interestRows,
      sales,
      calls,
      wastedRows,
      uploadedToday,
    ] = await Promise.all([
      db.opLead.groupBy({ by: ["stage"], _count: { _all: true } }),
      db.opLead.count(),
      db.opLead.count({ where: { stage: "new" } }),
      db.opLead.count({ where: { stage: { in: ACTIVE_STAGES } } }),
      db.opLead.count({ where: { stage: "converted" } }),
      db.opLead.count({ where: { stage: "lost" } }),
      db.opLead.count({ where: { priority: true } }),
      db.opLead.count({ where: { ownerId: null } }),
      db.opLead.count({ where: { nextFollowUpAt: { lt: now }, stage: { notIn: FINAL_STAGES } } }),
      db.opLead.count({ where: { wasted: true, wastedReview: "pending" } }),
      db.opLead.count({ where: { wasted: true, wastedReview: "confirmed" } }),
      db.opLead.groupBy({ by: ["interest"], _count: { _all: true } }),
      db.opUser.findMany({
        where: { role: "sales", active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      db.opCall.findMany({
        where: { at: { gte: weekAgo } },
        select: { byId: true, leadId: true, outcome: true },
      }),
      db.opLead.findMany({
        where: { wasted: true, wastedReview: "pending" },
        orderBy: { wastedAt: "desc" },
        take: 50,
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
      count: interestRows
        .filter((r) => interestOf(r.interest) === key)
        .reduce((a, r) => a + r._count._all, 0),
    }));

    // Per-salesperson performance: their book size, calls in the last 7
    // days, all-time answered calls, conversion, overdue follow-ups and
    // wasted marks waiting for review.
    const leadsByOwner = await db.opLead.groupBy({ by: ["ownerId"], _count: { _all: true } });
    const owned = await db.opLead.groupBy({
      by: ["ownerId", "stage", "wasted", "wastedReview"],
      _count: { _all: true },
    });
    const overdueByOwner = await db.opLead.groupBy({
      by: ["ownerId"],
      _count: { _all: true },
      where: { nextFollowUpAt: { lt: now }, stage: { notIn: FINAL_STAGES } },
    });
    const perSales = sales.map((u) => {
      const mine = owned.filter((o) => o.ownerId === u.id);
      const count = (s: string) =>
        mine.filter((o) => o.stage === s).reduce((a, o) => a + o._count._all, 0);
      const leads = leadsByOwner.find((r) => r.ownerId === u.id)?._count._all ?? 0;
      const calls7 = calls.filter((c) => c.byId === u.id);
      return {
        userId: u.id,
        name: u.name,
        leads,
        calls7d: calls7.length,
        answered7d: calls7.filter((c) => c.outcome === "answered").length,
        converted: count("converted"),
        lost: count("lost"),
        overdue: overdueByOwner.find((r) => r.ownerId === u.id)?._count._all ?? 0,
        wastedPending: mine
          .filter((o) => o.wasted && o.wastedReview === "pending")
          .reduce((a, o) => a + o._count._all, 0),
        wastedTotal: mine
          .filter((o) => o.wasted)
          .reduce((a, o) => a + o._count._all, 0),
      };
    });

    return ok({
      date: today,
      kpis: {
        totalLeads,
        new: newCount,
        active: activeCount,
        converted: convertedCount,
        lost: lostCount,
        priority: priorityCount,
        unassigned: unassignedCount,
        overdue: overdueCount,
        wastedPending: wastedPendingCount,
        wastedConfirmed: wastedConfirmedCount,
        uploadedToday,
        conversionRate: pct(convertedCount, totalLeads),
      },
      funnel,
      interest,
      perSales,
      wastedQueue: wastedRows.map((l) => ({
        id: l.id,
        name: l.name,
        phone: l.phone,
        stage: l.stage,
        ownerId: l.ownerId,
        ownerName: l.ownerId ? sales.find((s) => s.id === l.ownerId)?.name ?? null : null,
        wastedReason: l.wastedReason,
        wastedAt: l.wastedAt?.toISOString() ?? null,
      })),
    });
  } catch (e) {
    return fail(e);
  }
}
