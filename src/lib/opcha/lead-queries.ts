// OP CHA — shared lead query builders. The daily-focus KPI counts
// (GET /leads/summary) and the lead list (GET /leads) MUST derive their
// WHERE clauses from this one module so the card counts can never diverge
// from what the list shows after a card is clicked. All day windows are
// computed server-side in Asia/Dhaka (fixed +06:00, no DST).
import type { Prisma } from "@prisma/client";
import { addDays, dhakaDateTime, dhakaToday } from "./time";
import { FINAL_STAGES } from "./types";
import type { PublicUser } from "./types";

/** Follow-up date windows offered by the compact filter toolbar. */
export type FollowUpMode = "upto_today" | "today" | "overdue" | "tomorrow" | "week" | "custom";
export const FOLLOWUP_MODES: readonly FollowUpMode[] = [
  "upto_today",
  "today",
  "overdue",
  "tomorrow",
  "week",
  "custom",
];
/** Modes that appear in the Follow-up dropdown (upto_today is the hidden default tab). */
export const FOLLOWUP_DROPDOWN: readonly FollowUpMode[] = ["today", "overdue", "tomorrow", "week", "custom"];

/**
 * Role scope, identical to the list endpoint's rule: reps see ONLY their own
 * leads (owner or collaborator); the ops lead (admin) sees the whole book.
 */
export function visibleScopeWhere(me: Pick<PublicUser, "id" | "role">): Prisma.OpLeadWhereInput {
  if (me.role === "sales") {
    return { OR: [{ ownerId: me.id }, { collaborators: { contains: JSON.stringify(me.id) } }] };
  }
  return {};
}

export interface DayWindow {
  start?: Date;
  end?: Date;
}

/**
 * Asia/Dhaka day windows for follow-up filtering:
 * - upto_today: everything before the end of today (overdue + today) — the default tab
 * - today:      [start of today, end of today)
 * - overdue:    anything before the start of today
 * - tomorrow:   [end of today, end of tomorrow)
 * - week:       [start of today, end of today+7)
 * - custom:     [from 00:00 Dhaka, to-next-day 00:00 Dhaka)
 */
export function followUpWindow(mode: FollowUpMode, from?: string, to?: string): DayWindow | null {
  const today = dhakaToday();
  const startOfToday = dhakaDateTime(today);
  const endOfToday = dhakaDateTime(addDays(today, 1));
  switch (mode) {
    case "upto_today":
      return { end: endOfToday };
    case "today":
      return { start: startOfToday, end: endOfToday };
    case "overdue":
      return { end: startOfToday };
    case "tomorrow":
      return { start: endOfToday, end: dhakaDateTime(addDays(today, 2)) };
    case "week":
      return { start: startOfToday, end: dhakaDateTime(addDays(today, 8)) };
    case "custom": {
      if (!from && !to) return null;
      const start = from ? dhakaDateTime(from) : undefined;
      const end = to ? dhakaDateTime(addDays(to, 1)) : undefined;
      if (!start && !end) return null;
      return { start, end };
    }
    default:
      return null;
  }
}

/** WHERE for a follow-up window on nextFollowUpAt (null = no window). */
export function followUpWhere(mode: FollowUpMode, from?: string, to?: string): Prisma.OpLeadWhereInput | null {
  const w = followUpWindow(mode, from, to);
  if (!w) return null;
  const range: Prisma.DateTimeFilter = {};
  if (w.start) range.gte = w.start;
  if (w.end) range.lt = w.end;
  return { nextFollowUpAt: range };
}

/** Not closed = not won, not lost and not wasted. */
export function notClosedWhere(): Prisma.OpLeadWhereInput {
  return { AND: [{ stage: { notIn: FINAL_STAGES } }, { wasted: false }] };
}

/** WHERE for "assigned to me today" (assignedAt inside today's Dhaka window). */
export function assignedTodayWhere(): Prisma.OpLeadWhereInput {
  const today = dhakaToday();
  return { assignedAt: { gte: dhakaDateTime(today), lt: dhakaDateTime(addDays(today, 1)) } };
}
