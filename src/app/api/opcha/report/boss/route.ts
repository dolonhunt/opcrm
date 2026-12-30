// OP CHA — Boss report (simplified CRM): every lead's current status at a
// glance + each sales member's work (assigned, contacted, answered, visits,
// converted), plus ops work (uploaded). Admin/ops/viewer only.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";

export async function GET(req: Request) {
  try {
    await requireUser(["admin"]); // boss-only overview (simplified model)
    const url = new URL(req.url);
    const daysParam = Number(url.searchParams.get("days") ?? "30");
    const days = Number.isFinite(daysParam) && daysParam > 0 && daysParam <= 365 ? daysParam : 30;
    const since = new Date(Date.now() - days * 86400000);

    const [stageRows, interestRows, outcomeRows, leadsByOwner, callsByUser, visits, uploads] = await Promise.all([
      db.opLead.groupBy({ by: ["stage"], _count: { _all: true } }),
      db.opLead.groupBy({ by: ["interest"], _count: { _all: true } }),
      db.opLead.groupBy({ by: ["lastCallOutcome"], _count: { _all: true } }),
      db.opLead.groupBy({ by: ["ownerId"], _count: { _all: true } }),
      db.opCall.groupBy({ by: ["byId", "outcome"], where: { at: { gte: since } }, _count: { _all: true } }),
      db.opLead.count({ where: { visitStatus: "done", updatedAt: { gte: since } } }),
      db.opLead.groupBy({ by: ["uploadedById"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    ]);

    const users = await db.opUser.findMany({ select: { id: true, name: true, role: true } });
    const nameOf = new Map(users.map((u) => [u.id, u.name]));

    const byStage: Record<string, number> = {};
    for (const r of stageRows) byStage[r.stage] = r._count._all;
    const byInterest: Record<string, number> = {};
    for (const r of interestRows) byInterest[r.interest ?? "none-set"] = r._count._all;
    const byOutcome: Record<string, number> = {};
    for (const r of outcomeRows) byOutcome[r.lastCallOutcome ?? "none"] = r._count._all;

    const totalLeads = stageRows.reduce((a, r) => a + r._count._all, 0);
    const contacted = await db.opLead.count({ where: { contacted: true } });
    const converted = byStage["converted"] ?? 0;

    const callsMap = new Map<string, { total: number; answered: number }>();
    for (const r of callsByUser) {
      const cur = callsMap.get(r.byId) ?? { total: 0, answered: 0 };
      cur.total += r._count._all;
      if (r.outcome === "answered") cur.answered += r._count._all;
      callsMap.set(r.byId, cur);
    }

    const salesWork = leadsByOwner
      .filter((r) => r.ownerId)
      .map((r) => ({
        userId: r.ownerId as string,
        name: nameOf.get(r.ownerId as string) ?? "Unknown",
        assigned: r._count._all,
        calls: callsMap.get(r.ownerId as string)?.total ?? 0,
        answered: callsMap.get(r.ownerId as string)?.answered ?? 0,
      }))
      .sort((a, b) => b.assigned - a.assigned);

    const opsWork = uploads
      .filter((r) => r.uploadedById)
      .map((r) => ({
        userId: r.uploadedById as string,
        name: nameOf.get(r.uploadedById as string) ?? "Unknown",
        uploaded: r._count._all,
      }))
      .sort((a, b) => b.uploaded - a.uploaded);

    return ok({
      days,
      totalLeads,
      contacted,
      converted,
      visitsDone: visits,
      byStage,
      byInterest,
      byOutcome,
      salesWork,
      opsWork,
    });
  } catch (e) {
    return fail(e);
  }
}
