"use client";
// OP CHA — the salesperson's home screen: ONLY their assigned leads.
// Overdue follow-ups at the top in red (tap to open the lead), today's and
// tomorrow's Head-Office visits, quick day stats and recent leads.
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, ChevronRight, Phone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { FINAL_STAGES } from "@/lib/opcha/types";
import type { LeadDetail, Paged } from "@/lib/opcha/types";
import { prettyPhone } from "@/lib/opcha/phone";
import { useOpchaNav } from "./nav";
import { EmptyState, InterestBadge, Section, SkeletonRows, StageBadge } from "./ui-bits";

interface FollowupsBundle {
  overdue: { lead: LeadDetail; daysOverdue: number }[];
  todayVisits: LeadDetail[];
  tomorrowVisits: LeadDetail[];
  stats: { myLeads: number; callsToday: number; answeredToday: number; overdueCount: number };
}

function StatTile({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="flex flex-col rounded-xl border bg-background px-3 py-2.5">
      <span className={`text-xl font-bold tabular-nums leading-7 ${tone ?? ""}`}>{value}</span>
      <span className="text-[11px] font-medium leading-4 text-muted-foreground">{label}</span>
    </div>
  );
}

function LeadRow({ lead, onClick }: { lead: LeadDetail; onClick: () => void }) {
  const { t, fmtDate } = useI18n();
  const overdue =
    Boolean(lead.nextFollowUpAt) &&
    new Date(lead.nextFollowUpAt as string).getTime() < Date.now() &&
    !FINAL_STAGES.includes(lead.stage);
  return (
    <button
      type="button"
      className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 active:bg-muted"
      onClick={onClick}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{lead.name}</p>
        <p className="text-xs text-muted-foreground">{prettyPhone(lead.phone)}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <StageBadge stage={lead.stage} />
          {lead.interest ? <InterestBadge interest={lead.interest} /> : null}
          {lead.wasted ? <span className="text-[11px] font-medium text-amber-700">{t("l.wasted")}</span> : null}
          {overdue && lead.nextFollowUpAt ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-xs text-rose-700">
              <CalendarClock className="h-3 w-3" aria-hidden />
              {fmtDate(lead.nextFollowUpAt)}
            </span>
          ) : null}
        </div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

export function SalesHomeScreen() {
  const { t, fmtDate, fmtDateTime } = useI18n();
  const nav = useOpchaNav();
  const [fu, setFu] = useState<FollowupsBundle | null>(null);
  const [recent, setRecent] = useState<Paged<LeadDetail> | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [f, r] = await Promise.all([
        api<FollowupsBundle>("/followups"),
        api<Paged<LeadDetail>>("/leads?page=1"),
      ]);
      setFu(f);
      setRecent(r);
    } catch {
      /* handled by empty states */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !fu) return <SkeletonRows rows={5} />;
  if (!fu) return <EmptyState title={t("c.error")} />;

  return (
    <div className="space-y-4">
      {/* my day stats */}
      <div className="grid grid-cols-4 gap-2">
        <StatTile label={t("sh.myLeads")} value={fu.stats.myLeads} />
        <StatTile label={t("sh.callsToday")} value={fu.stats.callsToday} />
        <StatTile label={t("sh.answered")} value={fu.stats.answeredToday} tone="text-emerald-700" />
        <StatTile
          label={t("sh.overdue")}
          value={fu.stats.overdueCount}
          tone={fu.stats.overdueCount > 0 ? "text-rose-600" : ""}
        />
      </div>

      {/* overdue follow-ups — the red list at the top */}
      <Section title={`${t("sh.overdue")}${fu.overdue.length ? ` (${fu.overdue.length})` : ""}`}>
        {fu.overdue.length === 0 ? (
          <EmptyState title={t("c.empty")} icon={CalendarClock} />
        ) : (
          <Card className="border-rose-500/30">
            <CardContent className="divide-y p-0">
              {fu.overdue.map(({ lead, daysOverdue }) => (
                <div key={lead.id}>
                  <LeadRow lead={lead} onClick={() => nav.go("leads", { leadId: lead.id })} />
                  <div className="flex items-center justify-between px-3 pb-2 text-[11px] text-rose-700">
                    <span>
                      {t("l.daysOverdue", { n: daysOverdue })} · {t("l.attemptsN", { n: lead.attempts })}
                    </span>
                    <span className="flex items-center gap-1">
                      <Phone className="h-3 w-3" aria-hidden />
                      {fmtDateTime(lead.nextFollowUpAt ?? "")}
                    </span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </Section>

      {/* visits */}
      <Section title={t("sh.todayVisits")}>
        {fu.todayVisits.length === 0 ? (
          <p className="py-1 text-xs text-muted-foreground">{t("c.empty")}</p>
        ) : (
          <Card>
            <CardContent className="divide-y p-0">
              {fu.todayVisits.map((lead) => (
                <LeadRow key={lead.id} lead={lead} onClick={() => nav.go("leads", { leadId: lead.id })} />
              ))}
            </CardContent>
          </Card>
        )}
      </Section>
      <Section title={t("sh.tomorrowVisits")}>
        {fu.tomorrowVisits.length === 0 ? (
          <p className="py-1 text-xs text-muted-foreground">{t("c.empty")}</p>
        ) : (
          <Card>
            <CardContent className="divide-y p-0">
              {fu.tomorrowVisits.map((lead) => (
                <LeadRow key={lead.id} lead={lead} onClick={() => nav.go("leads", { leadId: lead.id })} />
              ))}
            </CardContent>
          </Card>
        )}
      </Section>

      {/* my recent leads */}
      <Section title={t("sh.myRecent")}>
        {!recent || recent.items.length === 0 ? (
          <EmptyState title={t("l.empty")} hint={t("l.emptyHint")} />
        ) : (
          <Card>
            <CardContent className="divide-y p-0">
              {recent.items.slice(0, 6).map((lead) => (
                <LeadRow key={lead.id} lead={lead} onClick={() => nav.go("leads", { leadId: lead.id })} />
              ))}
            </CardContent>
          </Card>
        )}
      </Section>
    </div>
  );
}
