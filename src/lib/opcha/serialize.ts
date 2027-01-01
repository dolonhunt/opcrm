// OP CHA — one shared OpLead serializer used by every lead-returning API
// route (list, detail, calls, followups, assign, import). Adds resolved
// user names and the wasted-lead fields.
import type { Lead, LeadDetail } from "./types";

type LeadRecord = {
  id: string;
  name: string;
  phone: string;
  source: string;
  note: string | null;
  uploadBatchId: string | null;
  uploadedById: string | null;
  stage: string;
  contacted: boolean;
  firstContactById: string | null;
  ownerId: string | null;
  assignedAt: Date | null;
  collaborators: string;
  lastCallOutcome: string | null;
  attempts: number;
  priority: boolean;
  lastContactAt: Date | null;
  nextFollowUpAt: Date | null;
  interest: string | null;
  budget: string | null;
  preferredArea: string | null;
  visitDate: string | null;
  visitTime: string | null;
  visitStatus: string | null;
  visitHostId: string | null;
  converted: string | null;
  convertedAt: Date | null;
  lostReason: string | null;
  wasted: boolean;
  wastedReason: string | null;
  wastedById: string | null;
  wastedAt: Date | null;
  wastedReview: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type Names = Map<string, { name: string; role: string }>;

export function serializeLead(l: LeadRecord, names: Names): LeadDetail {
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
    assignedAt: l.assignedAt?.toISOString() ?? null,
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
    wasted: l.wasted,
    wastedReason: l.wastedReason,
    wastedById: l.wastedById,
    wastedAt: l.wastedAt?.toISOString() ?? null,
    wastedReview: l.wastedReview as Lead["wastedReview"],
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
    ownerName: l.ownerId ? names.get(l.ownerId)?.name ?? null : null,
    hostName: l.visitHostId ? names.get(l.visitHostId)?.name ?? null : null,
    uploadedByName: l.uploadedById ? names.get(l.uploadedById)?.name ?? null : null,
    wastedByName: l.wastedById ? names.get(l.wastedById)?.name ?? null : null,
  };
}
