"use client";
// OP CHA — cross-screen navigation context: lets any screen (dashboard,
// sales home) deep-link into the leads screen with a specific lead, or
// with pre-applied list filters (e.g. one salesperson's book, wasted
// queue, overdue follow-ups).
import { createContext, useContext } from "react";

export type ViewKey =
  | "admin-dash"
  | "sales-home"
  | "leads"
  | "pipeline"
  | "upload"
  | "users"
  | "profile";

/** Pre-applied filters for the leads list (mirror the list query params). */
export interface LeadFilter {
  q?: string;
  stage?: string;
  interest?: string;
  outcome?: string;
  overdue?: boolean;
  priority?: boolean;
  wasted?: boolean;
  owner?: string; // user id | "none" for unassigned
}

export interface NavParams {
  leadId?: string;
  filter?: LeadFilter;
}

interface NavCtx {
  go: (view: ViewKey, params?: NavParams) => void;
  leadId: string | null;
  filter: LeadFilter | null;
  clearLeadId: () => void;
  clearFilter: () => void;
}

export const OpchaNavCtx = createContext<NavCtx | null>(null);

export function useOpchaNav(): NavCtx {
  const ctx = useContext(OpchaNavCtx);
  if (!ctx) throw new Error("useOpchaNav outside shell");
  return ctx;
}
