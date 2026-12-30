// OP CHA module 2-b — POST /api/opcha/calls: log a call against a lead.
// Runs in a transaction mirroring the spec §11 onCallCreated trigger: the
// lead gets contacted=true, attempts+1, lastCallOutcome, lastContactAt, the
// new nextFollowUpAt, stage new->contacted; the caller becomes owner (and
// firstContactBy) on unclaimed leads, otherwise joins collaborators.
// Business rule: non-final stages require nextFollowUpAt unless the number
// was wrong (spec §5) -> 422 followup_required.
import { db } from "@/lib/db";
import { requireUser, usersLite } from "@/lib/opcha/auth";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { FINAL_STAGES } from "@/lib/opcha/types";
import type { Call, Lead } from "@/lib/opcha/types";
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

const Body = z.object({
  leadId: z.string().min(1),
  outcome: z.enum(["answered", "no_answer", "busy", "off", "wrong", "callback"]),
  interest: z.enum(["hot", "warm", "cold", "none"]).optional(),
  note: z.string().max(500).optional(),
  nextFollowUpAt: z.iso.datetime().optional(),
  durationSec: z.number().int().min(0).max(36000).optional(),
});

export async function POST(req: Request) {
  try {
    const me = await requireUser(["sales", "admin", "ops"]);
    const body = Body.parse(await readJson(req));
    const lead = await db.opLead.findUnique({ where: { id: body.leadId } });
    if (!lead) throw new ApiError(404, "not_found");
    // Sales may only work leads assigned to them (owner or collaborator);
    // unassigned leads stay with the operation team until handed out.
    if (me.role === "sales") {
      const collaborators = JSON.parse(lead.collaborators) as string[];
      if (lead.ownerId !== me.id && !collaborators.includes(me.id)) {
        throw new ApiError(403, "forbidden");
      }
    }

    const isFinal = (FINAL_STAGES as readonly string[]).includes(lead.stage);
    if (!isFinal && body.outcome !== "wrong" && !body.nextFollowUpAt) {
      throw new ApiError(422, "followup_required");
    }

    const now = new Date();
    const nextFUp = body.nextFollowUpAt ? new Date(body.nextFollowUpAt) : null;

    const result = await db.$transaction(async (tx) => {
      const call = await tx.opCall.create({
        data: {
          leadId: lead.id,
          byId: me.id,
          at: now,
          outcome: body.outcome,
          interest: body.interest ?? null,
          note: body.note ?? null,
          nextFollowUpAt: nextFUp,
          durationSec: body.durationSec ?? null,
        },
      });

      const collaborators = JSON.parse(lead.collaborators) as string[];
      let ownerId = lead.ownerId;
      let firstContactById = lead.firstContactById;
      if (!ownerId) {
        ownerId = me.id;
        firstContactById = me.id;
      } else if (ownerId !== me.id && !collaborators.includes(me.id)) {
        collaborators.push(me.id);
      }

      const updated = await tx.opLead.update({
        where: { id: lead.id },
        data: {
          contacted: true,
          attempts: { increment: 1 },
          lastCallOutcome: body.outcome,
          lastContactAt: now,
          nextFollowUpAt: nextFUp,
          interest: body.interest ?? undefined,
          ownerId,
          firstContactById,
          collaborators: JSON.stringify(collaborators),
          stage: lead.stage === "new" ? "contacted" : undefined,
        },
      });
      return { call, updated };
    });

    const names = await usersLite();
    return ok({
      call: {
        id: result.call.id,
        leadId: result.call.leadId,
        byId: result.call.byId,
        at: result.call.at.toISOString(),
        outcome: result.call.outcome as Call["outcome"],
        interest: result.call.interest as Call["interest"],
        note: result.call.note,
        nextFollowUpAt: result.call.nextFollowUpAt?.toISOString() ?? null,
        durationSec: result.call.durationSec,
        byName: names.get(result.call.byId)?.name ?? "—",
      } satisfies Call & { byName: string },
      lead: serializeLead(result.updated, names),
    });
  } catch (e) {
    return fail(e);
  }
}
