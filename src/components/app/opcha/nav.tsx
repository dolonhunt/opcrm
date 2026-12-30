"use client";
// OP CHA — cross-screen navigation context: lets any screen (e.g. sales home,
// dashboards, reports) deep-link into the leads screen with a specific lead.
import { createContext, useContext } from "react";

export type ViewKey =
  | "today"
  | "my-tasks"
  | "sales-home"
  | "leads"
  | "pipeline"
  | "upload"
  | "lead-dash"
  | "admin-dash"
  | "team"
  | "assign-task"
  | "reports"
  | "meetings"
  | "notices"
  | "users"
  | "profile";

export interface NavParams {
  leadId?: string;
}

interface NavCtx {
  go: (view: ViewKey, params?: NavParams) => void;
  leadId: string | null;
  clearLeadId: () => void;
}

export const OpchaNavCtx = createContext<NavCtx | null>(null);

export function useOpchaNav(): NavCtx {
  const ctx = useContext(OpchaNavCtx);
  if (!ctx) throw new Error("useOpchaNav outside shell");
  return ctx;
}
