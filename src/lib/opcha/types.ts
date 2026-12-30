// OP CHA — shared domain types and enumerations. This file is the single
// source of truth for API payloads across all /api/opcha routes and the
// client screens. Codes are stored as strings; labels are translated in UI.
import type { Lang } from "./i18n/core";

export type Role = "admin" | "member" | "ops" | "sales" | "viewer";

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

export const ROLES: Role[] = ["admin", "member", "ops", "sales", "viewer"];

/* ---------------- Tasks & daily flow ---------------- */

export type TaskStatus = "planned" | "done" | "partial" | "not_done";
export type TaskSource = "self" | "assigned" | "unplanned" | "meeting";
export type FailReason =
  | "dependency"
  | "resource"
  | "client_delay"
  | "leave"
  | "priority_change"
  | "other";

export const TASK_STATUSES: TaskStatus[] = ["planned", "done", "partial", "not_done"];
export const FAIL_REASONS: FailReason[] = [
  "dependency",
  "resource",
  "client_delay",
  "leave",
  "priority_change",
  "other",
];
export const PRIORITIES = [1, 2, 3, 4] as const; // 1 = highest
export const TASK_CATEGORIES = ["general", "field_visit", "documentation", "franchise", "office"] as const;

export interface Task {
  id: string;
  title: string;
  description: string | null;
  assigneeId: string;
  assignedById: string | null;
  source: TaskSource;
  priority: number;
  dueDate: string | null; // YYYY-MM-DD
  date: string; // working day YYYY-MM-DD
  category: string;
  status: TaskStatus;
  progress: number; // 0..100
  note: string | null;
  failReason: FailReason | null;
  failNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NextDayPlanItem {
  title: string;
  priority: number; // 1..4
}

export interface DailyLog {
  id: string;
  userId: string;
  date: string;
  morningAt: string | null;
  eveningAt: string | null;
  morningLate: boolean;
  eveningLate: boolean;
  nextDayPlan: NextDayPlanItem[];
  summary: string | null;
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

export type CallOutcome = "answered" | "no_answer" | "busy" | "off" | "wrong" | "callback";
export const CALL_OUTCOMES: CallOutcome[] = ["answered", "no_answer", "busy", "off", "wrong", "callback"];
export type Interest = "hot" | "warm" | "cold" | "none";
export const INTERESTS: Interest[] = ["hot", "warm", "cold", "none"];
export type VisitStatus = "planned" | "done" | "rescheduled" | "no_show";
export const VISIT_STATUSES: VisitStatus[] = ["planned", "done", "rescheduled", "no_show"];
export const CONV_STATES = ["pending", "yes", "no"] as const;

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
  createdAt: string;
  updatedAt: string;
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

/* ---------------- Meetings & notices ---------------- */

export interface ActionItem {
  text: string;
  ownerId: string | null;
  due: string | null; // YYYY-MM-DD
  taskId: string | null;
}

export interface Meeting {
  id: string;
  title: string;
  date: string;
  attendees: string[];
  agenda: string | null;
  notes: string | null;
  decisions: string | null;
  actionItems: ActionItem[];
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export type NoticePriority = "normal" | "high" | "urgent";

export interface Notice {
  id: string;
  title: string;
  body: string;
  priority: NoticePriority;
  pinned: boolean;
  expiresAt: string | null;
  readBy: Record<string, string>; // uid -> ISO timestamp
  createdById: string;
  createdAt: string;
  updatedAt: string;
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
