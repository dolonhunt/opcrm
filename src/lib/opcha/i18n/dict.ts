// OP CHA — merged dictionary. Core keys are shared; each module owns its own
// namespaced dictionary file (tasks / leads / org / reports).
import { coreI18n } from "./core";
import { tasksI18n } from "./tasks";
import { leadsI18n } from "./leads";
import { orgI18n } from "./org";
import { reportsI18n } from "./reports";
import type { Lang } from "./core";

const merged: Record<Lang, Record<string, string>> = {
  en: { ...coreI18n.en, ...tasksI18n.en, ...leadsI18n.en, ...orgI18n.en, ...reportsI18n.en },
  bn: { ...coreI18n.bn, ...tasksI18n.bn, ...leadsI18n.bn, ...orgI18n.bn, ...reportsI18n.bn },
  zh: { ...coreI18n.zh, ...tasksI18n.zh, ...leadsI18n.zh, ...orgI18n.zh, ...reportsI18n.zh },
};

export const dict = merged;
