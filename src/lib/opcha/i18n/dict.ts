// OP CHA — merged dictionary. Core keys are shared; each module owns its own
// namespaced dictionary file (leads / org). Leads-only CRM: tasks and reports
// dictionaries were removed with the non-lead modules.
import { coreI18n } from "./core";
import { leadsI18n } from "./leads";
import { orgI18n } from "./org";
import type { Lang } from "./core";

const merged: Record<Lang, Record<string, string>> = {
  en: { ...coreI18n.en, ...leadsI18n.en, ...orgI18n.en },
  bn: { ...coreI18n.bn, ...leadsI18n.bn, ...orgI18n.bn },
  zh: { ...coreI18n.zh, ...leadsI18n.zh, ...orgI18n.zh },
};

export const dict = merged;
