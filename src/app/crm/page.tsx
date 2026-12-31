import type { Metadata } from "next";
import { OpchaApp } from "@/components/app/opcha/opcha-app";

/**
 * /crm — alias of the root page, kept so bookmarks and shared links to
 * /crm from the old deployment keep working.
 */
export const metadata: Metadata = {
  title: "OP CHA — Franchise Leads CRM",
};

export default function CrmAliasPage() {
  return <OpchaApp />;
}
