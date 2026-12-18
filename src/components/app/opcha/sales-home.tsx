"use client";
// OP CHA module 2-b — sales home (spec §6): overdue follow-ups in red at the
// top (tapping a card opens the log-call sheet directly), today's and
// tomorrow's planned visits, and quick day stats. All data from
// GET /api/opcha/followups.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarCheck, ChevronRight, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { prettyPhone } from "@/lib/opcha/phone";
import { Badge, EmptyState, Section, SkeletonRows, StageBadge } from "./ui-bits";
import type { ScreenProps } from "./shared";
import { useOpchaNav } from "./nav";
import { LogCallSheet } from "./log-call-sheet";
import type { LeadDetail } from "./seven-point";

interface FollowupsBundle {
  overdue: { lead: LeadDetail; daysOverdue: number }[];
  todayVisits: LeadDetail[];
  tomorrowVisits: LeadDetail[];
  stats: { myLeads: number; callsToday: number; answeredToday: number; overdueCount: number };
}

function StatCard({ value, label }: { value: number; label: string }) {
  const { fmtNum } = useI18n();
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-2xl font-bold tabular-nums">{fmtNum(value)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

function VisitCard({ lead, onOpen }: { lead: LeadDetail; onOpen: () => void }) {
  const { t } = useI18n();
  const host = lead.hostName;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted/50 active:bg-muted"
    >
      <CalendarCheck className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{lead.name}</p>
        <p className="text-xs text-muted-foreground">
          {prettyPhone(lead.phone)}
          {lead.visitTime ? ` · ${lead.visitTime}` : ""}
          {host ? ` · ${host}` : ""}
        </p>
      </div>
      <StageBadge stage={lead.stage} />
      <span className="sr-only">{t("c.open")}</span>
    </button>
  );
}

export function SalesHomeScreen({ user }: ScreenProps) {
  const { t } = useI18n();
  const nav = useOpchaNav();
  const [data, setData] = useState<FollowupsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheetLead, setSheetLead] = useState<LeadDetail | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  // Keep the toast string stable: the i18n translator identity changes on
  // re-renders, which would otherwise re-trigger the load effect forever.
  const errorMsg = t("c.error");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api<FollowupsBundle>("/followups"));
    } catch {
      toast.error(errorMsg);
    } finally {
      setLoading(false);
    }
  }, [errorMsg]);

  useEffect(() => {
    void load();
  }, [load]);

  function openLog(lead: LeadDetail) {
    setSheetLead(lead);
    setLogOpen(true);
  }

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonRows rows={3} />
        <SkeletonRows rows={2} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* overdue follow-ups — red at top (spec §5) */}
      <Section
        title={t("sh.overdue")}
        right={
          data.overdue.length > 0 ? (
            <Badge tone="rose">{t("l.daysOverdue", { n: data.overdue.length })}</Badge>
          ) : null
        }
      >
        {data.overdue.length === 0 ? (
          <EmptyState title={t("sh.noOverdue")} icon={Clock} />
        ) : (
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {data.overdue.map((o) => (
              <div
                key={o.lead.id}
                className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3"
              >
                <button
                  type="button"
                  className="min-h-[44px] flex-1 text-left"
                  onClick={() => openLog(o.lead)}
                >
                  <p className="truncate text-sm font-medium">{o.lead.name}</p>
                  <p className="text-xs text-muted-foreground">{prettyPhone(o.lead.phone)}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge tone="rose">{t("l.daysOverdue", { n: o.daysOverdue })}</Badge>
                    <StageBadge stage={o.lead.stage} />
                  </div>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 shrink-0"
                  aria-label={t("c.open")}
                  onClick={() => nav.go("leads", { leadId: o.lead.id })}
                >
                  <ChevronRight className="h-5 w-5" aria-hidden />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* quick stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard value={data.stats.myLeads} label={t("sh.myLeads")} />
        <StatCard value={data.stats.callsToday} label={t("sh.callsToday")} />
        <StatCard value={data.stats.answeredToday} label={t("sh.answered")} />
        <StatCard value={data.stats.overdueCount} label={t("sh.overdueCount")} />
      </div>

      {/* today's visits */}
      <Section title={t("sh.todayVisits")}>
        {data.todayVisits.length === 0 ? (
          <EmptyState title={t("sh.noVisits")} icon={CalendarCheck} />
        ) : (
          <div className="space-y-2">
            {data.todayVisits.map((v) => (
              <VisitCard key={v.id} lead={v} onOpen={() => nav.go("leads", { leadId: v.id })} />
            ))}
          </div>
        )}
      </Section>

      {/* tomorrow's visits */}
      <Section title={t("sh.tomorrowVisits")}>
        {data.tomorrowVisits.length === 0 ? (
          <EmptyState title={t("sh.noVisits")} icon={CalendarCheck} />
        ) : (
          <div className="space-y-2">
            {data.tomorrowVisits.map((v) => (
              <VisitCard key={v.id} lead={v} onOpen={() => nav.go("leads", { leadId: v.id })} />
            ))}
          </div>
        )}
      </Section>

      {sheetLead ? (
        <LogCallSheet
          lead={sheetLead}
          open={logOpen}
          onOpenChange={setLogOpen}
          onLogged={() => void load()}
        />
      ) : null}
    </div>
  );
}
