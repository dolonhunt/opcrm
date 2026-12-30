import type { Metadata } from "next";
import { PublicLeadForm } from "@/components/app/opcha/public-lead-form";

/**
 * /lead-form — PUBLIC online lead form (no login): the "better version" of the
 * BD team's Google Form → "Leads from Online" sheet flow. Submissions go
 * straight into the OP CHA CRM lead pipeline (source "online_form") so sales
 * calls and follow-ups are tracked from the very first day.
 */
export const metadata: Metadata = {
  title: "OP CHA — Become a franchise partner",
  description:
    "Register your interest in the Cha Town franchise. Our BD team will call you within one working day.",
  applicationName: "OP CHA",
  robots: { index: true, follow: true },
};

export default function LeadFormPage() {
  return <PublicLeadForm />;
}
