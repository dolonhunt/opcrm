// OP CHA module 2-b — GET /api/opcha/leads: paginated lead list with search,
// stage/interest/outcome filters, overdue flag and role scoping (sales sees
// own + collaborator + unclaimed leads; admin/ops/viewer see all).
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { fail, ok } from "@/lib/opcha/http";
import { PAGE_SIZE, CALL_OUTCOMES, FINAL_STAGES, INTERESTS, LEAD_STAGES } from "@/lib/opcha/types";
import type { Lead } from "@/lib/opcha/types";
import type { Prisma } from "@prisma/client";

type LeadRecord = NonNullable<Awaited<ReturnType<typeof db.opLead.findFirst>>>;
type Names = Map<string, { name: string; role: string }>;

/** Serialize a Prisma OpLead row to the wire Lead DTO + resolved names. */
function serializeLead(l: LeadRecord, names: Names): Lead & {
  ownerName: string | null;
  hostName: string | null;
  uploadedByName: string | null;
} {
  return {
    id: l.id,
    name: l.name,
    phone: l.phone,
    source: l.source,
    note: l.note,
    uploadBatchId: l.uploadBatchId,
    uploadedById: l.uploadedById,
    stage: l.stage as Lead["stage"],
    contacted: l.contacted,
    firstContactById: l.firstContactById,
    ownerId: l.ownerId,
    collaborators: JSON.parse(l.collaborators) as string[],
    lastCallOutcome: l.lastCallOutcome as Lead["lastCallOutcome"],
    attempts: l.attempts,
    priority: l.priority,
    lastContactAt: l.lastContactAt?.toISOString() ?? null,
    nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
    interest: l.interest as Lead["interest"],
    budget: l.budget,
    preferredArea: l.preferredArea,
    visitDate: l.visitDate,
    visitTime: l.visitTime,
    visitStatus: l.visitStatus as Lead["visitStatus"],
    visitHostId: l.visitHostId,
    converted: l.converted as Lead["converted"],
    convertedAt: l.convertedAt?.toISOString() ?? null,
    lostReason: l.lostReason,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
    ownerName: l.ownerId ? names.get(l.ownerId)?.name ?? null : null,
    hostName: l.visitHostId ? names.get(l.visitHostId)?.name ?? null : null,
    uploadedByName: l.uploadedById ? names.get(l.uploadedById)?.name ?? null : null,
  };
}

export async function GET(req: Request) {
  try {
    const me = await requireUser(["admin", "ops", "sales", "viewer"]);
    const url = new URL(req.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const stage = url.searchParams.get("stage") ?? "";
    const interest = url.searchParams.get("interest") ?? "";
    const outcome = url.searchParams.get("outcome") ?? "";
    const overdue = url.searchParams.get("overdue") === "1";
    const priorityOnly = url.searchParams.get("priority") === "1";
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
    // Operation lead drilling into one salesperson's book (admin/ops only).
    if (owner && (me.role === "admin" || me.role === "ops")) {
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
    const where: Prisma.OpLeadWhereInput = { AND: and };

    // Stage counts for the pipeline board — same role visibility as the list
    // itself but WITHOUT the stage filter, so the board shows the whole flow
    // (1st contact → end) for the signed-in user.
    const scopeOnly: Prisma.OpLeadWhereInput[] = [];
    if (me.role === "sales") {
      scopeOnly.push({
        OR: [{ ownerId: me.id }, { collaborators: { contains: JSON.stringify(me.id) } }],
      });
    }
    if (q) scopeOnly.push({ OR: [{ name: { contains: q } }, { phone: { contains: q } }] });
    const scopeWhere: Prisma.OpLeadWhereInput = { AND: scopeOnly };
    const grouped = await db.opLead.groupBy({
      by: ["stage"],
      _count: { _all: true },
      where: scopeWhere,
    });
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
    });
  } catch (e) {
    return fail(e);
  }
}
