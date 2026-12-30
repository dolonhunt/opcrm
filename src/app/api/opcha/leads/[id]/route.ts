// OP CHA — GET/PATCH /api/opcha/leads/[id]: lead detail (lead + call
// timeline + names map) and guarded updates. Business guards: visit_scheduled
// needs visitDate + visitHostId; lost needs lostReason; converted=="yes"
// stamps stage converted + convertedAt. Wasted flow: a salesperson (or the
// admin) marks a lead wasted with a reason -> wastedReview "pending"; the
// operation lead reviews it -> "confirmed" (stays wasted) or "restored"
// (back in the book). Every update writes an OpAuditLog diff.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { serializeLead } from "@/lib/opcha/serialize";
import { WASTED_REASONS } from "@/lib/opcha/types";
import type { Call } from "@/lib/opcha/types";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

/** Sales may only see leads assigned to them (owner or collaborator).
 * Unassigned leads are visible to the operation lead only. */
function canSeeLead(lead: { ownerId: string | null; collaborators: string }, me: { id: string }): boolean {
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
  // wasted flow
  wasted: z.boolean().optional(),
  wastedReason: z.enum(WASTED_REASONS).optional(),
  wastedNote: z.string().max(500).optional(),
  wastedReview: z.enum(["pending", "confirmed", "restored"]).optional(),
});

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const me = await requireUser(["admin", "sales"]);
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
    // Journey history (stage flow 1st → end): audit-log entries for this
    // lead, newest first. Each entry carries the field diff [{field, from, to}].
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
    const me = await requireUser(["admin", "sales"]);
    const { id } = await ctx.params;
    const body = PatchBody.parse(await readJson(req));
    const lead = await db.opLead.findUnique({ where: { id } });
    if (!lead) throw new ApiError(404, "not_found");
    if (me.role === "sales" && !canSeeLead(lead, me)) throw new ApiError(403, "forbidden");
    // Priority marking is the boss's eye only.
    if (body.priority !== undefined && me.role !== "admin") throw new ApiError(403, "forbidden");
    // Wasted review decisions belong to the operation lead only.
    if (body.wastedReview !== undefined && me.role !== "admin") throw new ApiError(403, "forbidden");

    const data: Prisma.OpLeadUncheckedUpdateInput = {};

    /* ---- wasted flow (handled first so it can stand alone) ---- */
    let wastedAction: "update" | "wasted_marked" | "wasted_confirmed" | "wasted_restored" = "update";
    if (body.wasted === true && !lead.wasted) {
      if (!body.wastedReason) throw new ApiError(422, "wasted_requires_reason");
      wastedAction = "wasted_marked";
      data.wasted = true;
      data.wastedReason = `${body.wastedReason}${body.wastedNote ? `: ${body.wastedNote}` : ""}`;
      data.wastedById = me.id;
      data.wastedAt = new Date();
      data.wastedReview = "pending";
    } else if (body.wasted === false && lead.wasted) {
      wastedAction = "wasted_confirmed";
      data.wasted = false;
      data.wastedReview = "restored";
    } else if (body.wastedReview === "confirmed") {
      wastedAction = "wasted_confirmed";
      data.wasted = true;
      data.wastedReview = "confirmed";
    } else if (body.wastedReview === "restored") {
      wastedAction = "wasted_restored";
      data.wasted = false;
      data.wastedReview = "restored";
    }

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

    // Effective state after the patch, for business guards.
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
      ["wasted", lead.wasted, updated.wasted],
      ["wastedReason", lead.wastedReason, updated.wastedReason],
      ["wastedReview", lead.wastedReview, updated.wastedReview],
    ];
    const diff = fields
      .filter(([, from, to]) => from !== to)
      .map(([field, from, to]) => ({ field, from: from ?? null, to: to ?? null }));
    if (diff.length > 0) {
      await db.opAuditLog.create({
        data: {
          entity: "lead",
          entityId: lead.id,
          action: wastedAction === "update" ? "update" : wastedAction,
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
