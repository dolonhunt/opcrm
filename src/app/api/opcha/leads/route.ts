// OP CHA — GET /api/opcha/leads: paginated lead list with search and the
// pill filters (stage / interest / call outcome / overdue / priority /
// wasted / owner). Sales sees ONLY their assigned leads; the operation
// lead (admin) sees every lead and can drill into one salesperson's book.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { serializeLead } from "@/lib/opcha/serialize";
import { PAGE_SIZE, CALL_OUTCOMES, FINAL_STAGES, INTERESTS, LEAD_STAGES } from "@/lib/opcha/types";
import type { Prisma } from "@prisma/client";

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
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);

    const and: Prisma.OpLeadWhereInput[] = [];
    // Sales sees ONLY leads assigned to them (owner or collaborator).
    // Unassigned/new leads stay in the operation lead's inbox to hand out.
    if (me.role === "sales") {
      and.push({
        OR: [{ ownerId: me.id }, { collaborators: { contains: JSON.stringify(me.id) } }],
      });
    }
    if (q) and.push({ OR: [{ name: { contains: q } }, { phone: { contains: q } }] });
    // Operation lead drilling into one salesperson's book (admin only).
    if (owner && me.role === "admin") {
      and.push(owner === "none" ? { ownerId: null } : { ownerId: owner });
    }
    if ((LEAD_STAGES as readonly string[]).includes(stage)) and.push({ stage });
    if ((INTERESTS as readonly string[]).includes(interest)) and.push({ interest });
    if ((CALL_OUTCOMES as readonly string[]).includes(outcome)) and.push({ lastCallOutcome: outcome });
    if (overdue) {
      and.push({ nextFollowUpAt: { lt: new Date() } });
      and.push({ stage: { notIn: FINAL_STAGES } });
    }
    if (priorityOnly) and.push({ priority: true });
    if (wastedOnly) and.push({ wasted: true });
    const where: Prisma.OpLeadWhereInput = { AND: and };

    // Stage counts for the whole visible book (no stage filter) so the
    // chips can show how many leads sit in every step of the flow.
    const scopeOnly: Prisma.OpLeadWhereInput[] = [];
    if (me.role === "sales") {
      scopeOnly.push({
        OR: [{ ownerId: me.id }, { collaborators: { contains: JSON.stringify(me.id) } }],
      });
    }
    if (q) scopeOnly.push({ OR: [{ name: { contains: q } }, { phone: { contains: q } }] });
    if (owner && me.role === "admin") {
      scopeOnly.push(owner === "none" ? { ownerId: null } : { ownerId: owner });
    }
    const scopeWhere: Prisma.OpLeadWhereInput = { AND: scopeOnly };
    const [grouped, wastedPending] = await Promise.all([
      db.opLead.groupBy({ by: ["stage"], _count: { _all: true }, where: scopeWhere }),
      db.opLead.count({ where: { ...scopeWhere, wasted: true, wastedReview: "pending" } }),
    ]);
    const stageCounts: Record<string, number> = {};
    for (const g of grouped) stageCounts[g.stage] = g._count._all;

    const [rows, total] = await Promise.all([
      db.opLead.findMany({
        where,
        orderBy: [{ priority: "desc" }, { updatedAt: "desc" }],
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
      stageCounts,
      wastedPending,
    });
  } catch (e) {
    return fail(e);
  }
}
