// OP CHA — shared domain types and enumerations. This file is the single
// source of truth for API payloads across all /api/opcha routes and the
// client screens. Codes are stored as strings; labels are translated in UI.
import type { Lang } from "./i18n/core";

/** Two teams use this CRM: the operation lead (admin) and sales. */
export type Role = "admin" | "sales";
export const ROLES: Role[] = ["admin", "sales"];

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  lang: Lang;
  active: boolean;
  team: string | null;
}

/* ---------------- Leads ---------------- */

export const LEAD_STAGES = [
  "new",
  "contacted",
  "interested",
  "visit_scheduled",
  "visited",
  "negotiation",
  "converted",
  "lost",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const FINAL_STAGES: LeadStage[] = ["converted", "lost"];
/** Stages between "new" and the final close — the active pipeline. */
export const ACTIVE_STAGES: LeadStage[] = [
  "contacted",
  "interested",
  "visit_scheduled",
  "visited",
  "negotiation",
];

export type CallOutcome = "answered" | "no_answer" | "busy" | "off" | "wrong" | "callback";
export const CALL_OUTCOMES: CallOutcome[] = ["answered", "no_answer", "busy", "off", "wrong", "callback"];
export type Interest = "hot" | "warm" | "cold" | "none";
export const INTERESTS: Interest[] = ["hot", "warm", "cold", "none"];
export type VisitStatus = "planned" | "done" | "rescheduled" | "no_show";
export const VISIT_STATUSES: VisitStatus[] = ["planned", "done", "rescheduled", "no_show"];
export const CONV_STATES = ["pending", "yes", "no"] as const;

/** Wasted-lead marking: a salesperson flags a lead they could not work;
 * the operation lead reviews it (confirm keeps it wasted, restore puts it
 * back into the active book). */
export type WastedReview = "pending" | "confirmed" | "restored";
export const WASTED_REASONS = [
  "no_pickup",
  "not_interested",
  "wrong_number",
  "too_far",
  "budget",
  "duplicate",
  "other",
] as const;
export type WastedReason = (typeof WASTED_REASONS)[number];

export interface Lead {
  id: string; // phoneNorm
  name: string;
  phone: string;
  source: string;
  note: string | null;
  uploadBatchId: string | null;
  uploadedById: string | null;
  stage: LeadStage;
  contacted: boolean;
  firstContactById: string | null;
  ownerId: string | null;
  assignedAt: string | null; // stamped whenever the owner changes
  collaborators: string[];
  lastCallOutcome: CallOutcome | null;
  attempts: number;
  priority: boolean; // boss-marked priority lead (star)
  lastContactAt: string | null;
  nextFollowUpAt: string | null;
  interest: Interest | null;
  budget: string | null;
  preferredArea: string | null;
  visitDate: string | null; // YYYY-MM-DD — visits are ALWAYS Head Office
  visitTime: string | null;
  visitStatus: VisitStatus | null;
  visitHostId: string | null;
  converted: "pending" | "yes" | "no" | null;
  convertedAt: string | null;
  lostReason: string | null;
  wasted: boolean;
  wastedReason: string | null;
  wastedById: string | null;
  wastedAt: string | null;
  wastedReview: WastedReview | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadDetail extends Lead {
  ownerName: string | null;
  hostName: string | null;
  uploadedByName: string | null;
  wastedByName: string | null;
}

export interface Call {
  id: string;
  leadId: string;
  byId: string;
  at: string;
  outcome: CallOutcome;
  interest: Interest | null;
  note: string | null;
  nextFollowUpAt: string | null;
  durationSec: number | null;
}

/* ---------------- Shared API envelopes ---------------- */

export const PAGE_SIZE = 25;

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserLite {
  id: string;
  name: string;
  role: Role;
}
