import type { Metadata } from "next";
import { OpchaApp } from "@/components/app/opcha/opcha-app";

/**
 * / — the OP CHA CRM itself. One product per repo: this app IS the CRM.
 */
export const metadata: Metadata = {
  title: "OP CHA — Franchise Leads CRM",
  description:
    "The OP CHA lead pipeline: step-by-step guided calls, visits and closing — with supervisor tracking and sales books.",
};

export default function CrmPage() {
  return <OpchaApp />;
}
