// OP CHA module 2-b — GET/PATCH /api/opcha/leads/[id]: lead detail (lead +
// call timeline + names map) and guarded updates. Business guards per spec §5:
// visit_scheduled needs visitDate + visitHostId; lost needs lostReason;
// converted=="yes" stamps stage converted + convertedAt; converted=="no" with
// a lostReason stamps stage lost. Every update writes an OpAuditLog diff.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import type { Call, Lead } from "@/lib/opcha/types";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

type LeadRecord = NonNullable<Awaited<ReturnType<typeof db.opLead.findFirst>>>;
type Names = Map<string, { name: string; role: string }>;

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

/** Sales may only see leads assigned to them (owner or collaborator).
 * Unassigned leads are visible to the operation team only. */
function canSeeLead(lead: LeadRecord, me: { id: string }): boolean {
  if (lead.ownerId === me.id) return true;
  return (JSON.parse(lead.collaborators) as string[]).includes(me.id);
}

const PatchBody = z.object({
  stage: z.enum(["new", "contacted", "interested", "visit_scheduled", "visited", "negotiation", "converted", "lost"]).optional(),
  interest: z.enum(["hot", "warm", "cold", "none"]).nullable().optional(),
  budget: z.string().max(100).nullable().optional(),
  preferredArea: z.string().max(100).nullable().optional(),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  visitTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  visitStatus: z.enum(["planned", "done", "rescheduled", "no_show"]).nullable().optional(),
  visitHostId: z.string().nullable().optional(),
  converted: z.enum(["pending", "yes", "no"]).nullable().optional(),
  priority: z.boolean().optional(), // boss star only (admin role enforced below)
  lostReason: z.string().max(300).nullable().optional(),
  nextFollowUpAt: z.iso.datetime().nullable().optional(),
  note: z.string().max(1000).nullable().optional(),
});

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireUser(["admin", "ops", "sales", "viewer"]);
    const { id } = await ctx.params;
    const lead = await db.opLead.findUnique({ where: { id } });
    if (!lead) throw new ApiError(404, "not_found");
    if (me.role === "sales" && !canSeeLead(lead, me)) throw new ApiError(403, "forbidden");
    const names = await usersLite();
    const calls = await db.opCall.findMany({
      where: { leadId: id },
      orderBy: { at: "desc" },
      take: 100,
    });
    const callDtos: (Call & { byName: string })[] = calls.map((c) => ({
      id: c.id,
      leadId: c.leadId,
      byId: c.byId,
      at: c.at.toISOString(),
      outcome: c.outcome as Call["outcome"],
      interest: c.interest as Call["interest"],
      note: c.note,
      nextFollowUpAt: c.nextFollowUpAt?.toISOString() ?? null,
      durationSec: c.durationSec,
      byName: names.get(c.byId)?.name ?? "—",
    }));
    // Journey history (stage flow 1st → end): audit-log entries for this lead,
    // newest first. Each entry carries the field diff [{field, from, to}].
    const auditRows = await db.opAuditLog.findMany({
      where: { entity: "lead", entityId: id },
      orderBy: { at: "desc" },
      take: 100,
    });
    const history: {
      id: string;
      at: string;
      byId: string | null;
      byName: string;
      action: string;
      diff: { field: string; from: string | null; to: string | null }[];
    }[] = auditRows.map((a) => ({
      id: a.id,
      at: a.at.toISOString(),
      byId: a.byId,
      byName: a.byId ? names.get(a.byId)?.name ?? "—" : "—",
      action: a.action,
      diff: JSON.parse(a.diff) as { field: string; from: string | null; to: string | null }[],
    }));
    return ok({
      lead: serializeLead(lead, names),
      calls: callDtos,
      history,
      names: Object.fromEntries(names),
    });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireUser(["sales", "admin", "ops"]);
    const { id } = await ctx.params;
    const body = PatchBody.parse(await readJson(req));
    const lead = await db.opLead.findUnique({ where: { id } });
    if (!lead) throw new ApiError(404, "not_found");
    if (me.role === "sales" && !canSeeLead(lead, me)) throw new ApiError(403, "forbidden");
    // Priority marking is the boss's eye only.
    if (body.priority !== undefined && me.role !== "admin") throw new ApiError(403, "forbidden");

    const data: Prisma.OpLeadUncheckedUpdateInput = {};
    if (body.stage !== undefined) data.stage = body.stage;
    if (body.interest !== undefined) data.interest = body.interest;
    if (body.budget !== undefined) data.budget = body.budget;
    if (body.preferredArea !== undefined) data.preferredArea = body.preferredArea;
    if (body.visitDate !== undefined) data.visitDate = body.visitDate;
    if (body.visitTime !== undefined) data.visitTime = body.visitTime;
    if (body.visitStatus !== undefined) data.visitStatus = body.visitStatus;
    if (body.visitHostId !== undefined) data.visitHostId = body.visitHostId;
    if (body.converted !== undefined) data.converted = body.converted;
    if (body.priority !== undefined) data.priority = body.priority;
    if (body.lostReason !== undefined) data.lostReason = body.lostReason;
    if (body.note !== undefined) data.note = body.note;
    if (body.nextFollowUpAt !== undefined) {
      data.nextFollowUpAt = body.nextFollowUpAt === null ? null : new Date(body.nextFollowUpAt);
    }

    // Effective state after the patch, for business guards (spec §5).
    const eff = {
      stage: body.stage !== undefined ? body.stage : lead.stage,
      visitDate: body.visitDate !== undefined ? body.visitDate : lead.visitDate,
      visitHostId: body.visitHostId !== undefined ? body.visitHostId : lead.visitHostId,
      lostReason: body.lostReason !== undefined ? body.lostReason : lead.lostReason,
    };
    if (eff.stage === "visit_scheduled" && (!eff.visitDate || !eff.visitHostId)) {
      throw new ApiError(422, "visit_requires_date_host");
    }
    if (body.converted === "yes") {
      data.stage = "converted";
      data.converted = "yes";
      data.convertedAt = new Date();
    }
    if (body.converted === "no") {
      if (!eff.lostReason) throw new ApiError(422, "lost_requires_reason");
      data.stage = "lost";
    }
    if (body.stage === "lost" && !eff.lostReason) {
      throw new ApiError(422, "lost_requires_reason");
    }
    if (body.stage === "converted" && body.converted === undefined) {
      // Selecting the converted stage also stamps the conversion time.
      data.converted = "yes";
      data.convertedAt = new Date();
    }

    if (Object.keys(data).length === 0) throw new ApiError(422, "invalid");

    const updated = await db.opLead.update({ where: { id: lead.id }, data });

    // Audit diff: [{field, from, to}] for fields that actually changed.
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    const fields: [string, unknown, unknown][] = [
      ["stage", lead.stage, updated.stage],
      ["interest", lead.interest, updated.interest],
      ["budget", lead.budget, updated.budget],
      ["preferredArea", lead.preferredArea, updated.preferredArea],
      ["visitDate", lead.visitDate, updated.visitDate],
      ["visitTime", lead.visitTime, updated.visitTime],
      ["visitStatus", lead.visitStatus, updated.visitStatus],
      ["visitHostId", lead.visitHostId, updated.visitHostId],
      ["converted", lead.converted, updated.converted],
      ["convertedAt", iso(lead.convertedAt), iso(updated.convertedAt)],
      ["lostReason", lead.lostReason, updated.lostReason],
      ["nextFollowUpAt", iso(lead.nextFollowUpAt), iso(updated.nextFollowUpAt)],
      ["note", lead.note, updated.note],
    ];
    const diff = fields
      .filter(([, from, to]) => from !== to)
      .map(([field, from, to]) => ({ field, from: from ?? null, to: to ?? null }));
    if (diff.length > 0) {
      await db.opAuditLog.create({
        data: {
          entity: "lead",
          entityId: lead.id,
          action: "update",
          byId: me.id,
          diff: JSON.stringify(diff),
        },
      });
    }

    const names = await usersLite();
    return ok({ lead: serializeLead(updated, names) });
  } catch (e) {
    return fail(e);
  }
}
