"use client";
// OP CHA — lead dashboard (module 2-d): funnel, rates, interest distribution,
// no-contact 3+ days list (tap -> lead detail) and per-sales table.
import { useEffect, useState } from "react";
import { PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { dhakaToday } from "@/lib/opcha/time";
import { toast } from "sonner";
import type { Interest, LeadStage } from "@/lib/opcha/types";
import { EmptyState, Section, StageBadge } from "./ui-bits";
import { useOpchaNav } from "./nav";
import type { ScreenProps } from "./shared";

/* ---------------- local DTOs (mirror /api/opcha/stats?scope=leads) ---------------- */

interface LeadDash {
  funnel: { stage: LeadStage; count: number }[];
  interest: { interest: string; count: number }[];
  rates: {
    answerRate: number;
    contactRate: number;
    conversionRate: number;
    visitsThisWeek: number;
    noContact3Days: {
      lead: { id: string; name: string; phone: string; stage: LeadStage; interest: Interest | null; ownerId: string | null };
      lastContactAt: string | null;
    }[];
  };
  perSales: {
    userId: string;
    name: string;
    leads: number;
    callsToday: number;
    answeredToday: number;
    overdueFollowUps: number;
    visitsTomorrow: number;
  }[];
  uploadedToday: number;
}

/* ---------------- visual maps ---------------- */

const STAGE_BAR: Record<LeadStage, string> = {
  new: "bg-slate-400",
  contacted: "bg-teal-500",
  interested: "bg-amber-500",
  visit_scheduled: "bg-cyan-500",
  visited: "bg-green-500",
  negotiation: "bg-orange-500",
  converted: "bg-emerald-600",
  lost: "bg-rose-500",
};

const INTEREST_BAR: Record<string, string> = {
  hot: "bg-orange-500",
  warm: "bg-amber-500",
  cold: "bg-slate-400",
  none: "bg-slate-300 dark:bg-slate-600",
  unknown: "bg-muted-foreground/30",
};

const INTEREST_KEY: Record<string, string> = {
  hot: "lead.interest_hot",
  warm: "lead.interest_warm",
  cold: "lead.interest_cold",
  none: "lead.interest_none",
  unknown: "rep.interestUnknown",
};

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </Card>
  );
}

function BarRow({ label, count, total, max, bar }: { label: string; count: number; total: number; max: number; bar: string }) {
  const pctOfTotal = total > 0 ? Math.round((100 * count) / total) : 0;
  const width = max > 0 ? Math.max(2, Math.round((100 * count) / max)) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate font-medium">{label}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {count} · {pctOfTotal}%
        </span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
        <div className={`h-3 rounded-full ${bar}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

/* ---------------- screen ---------------- */

export function LeadDashScreen({ user }: ScreenProps) {
  const { t, fmtDate, fmtDateTime, fmtNum } = useI18n();
  const nav = useOpchaNav();
  const today = dhakaToday();
  const [date, setDate] = useState<string>(today);
  const [dash, setDash] = useState<{ forDate: string; data: LeadDash } | null>(null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<LeadDash>(`/stats?scope=leads&date=${date}`);
        if (!cancelled) {
          setDash({ forDate: date, data });
          setError(false);
        }
      } catch {
        if (!cancelled) {
          setError(true);
          toast.error(t("c.error"));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date, nonce]);

  const stale = !dash || dash.forDate !== date;
  const d = dash?.data;
  const funnelTotal = d ? d.funnel.reduce((a, f) => a + f.count, 0) : 0;
  const funnelMax = d ? Math.max(...d.funnel.map((f) => f.count), 1) : 1;
  const interestMax = d ? Math.max(...d.interest.map((i) => i.count), 1) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight">{t("rep.titleLeadDash")}</h1>
          <p className="text-xs text-muted-foreground">
            {fmtDate(date)} · {user.name}
          </p>
        </div>
        <Input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value || today)}
          className="h-11 w-auto"
          aria-label={t("c.date")}
        />
      </div>

      {error ? (
        <Card className="p-4">
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-muted-foreground">{t("c.error")}</p>
            <Button variant="outline" className="h-11" onClick={() => setNonce((n) => n + 1)}>
              {t("c.loading")}
            </Button>
          </div>
        </Card>
      ) : stale || !d ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : (
        <>
          {/* rate cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label={t("rep.conversionRate")} value={`${fmtNum(d.rates.conversionRate)}%`} />
            <StatCard label={t("rep.answerRate")} value={`${fmtNum(d.rates.answerRate)}%`} />
            <StatCard label={t("rep.visitsThisWeek")} value={fmtNum(d.rates.visitsThisWeek)} />
            <StatCard label={t("rep.uploadedToday")} value={fmtNum(d.uploadedToday)} />
          </div>

          {/* funnel */}
          <Section title={t("rep.funnel")} right={<span className="text-xs text-muted-foreground">{`${t("rep.contactRate")}: ${fmtNum(d.rates.contactRate)}%`}</span>}>
            {funnelTotal === 0 ? (
              <EmptyState title={t("rep.noLeads")} />
            ) : (
              <div className="space-y-3">
                {d.funnel.map((f) => (
                  <BarRow
                    key={f.stage}
                    label={t(`lead.stage_${f.stage}`)}
                    count={f.count}
                    total={funnelTotal}
                    max={funnelMax}
                    bar={STAGE_BAR[f.stage]}
                  />
                ))}
              </div>
            )}
          </Section>

          {/* interest distribution */}
          <Section title={t("rep.interestDist")}>
            {funnelTotal === 0 ? (
              <EmptyState title={t("rep.noLeads")} />
            ) : (
              <div className="space-y-3">
                {d.interest.map((i) => (
                  <BarRow
                    key={i.interest}
                    label={t(INTEREST_KEY[i.interest] ?? "rep.interestUnknown")}
                    count={i.count}
                    total={funnelTotal}
                    max={interestMax}
                    bar={INTEREST_BAR[i.interest] ?? "bg-muted-foreground/30"}
                  />
                ))}
              </div>
            )}
          </Section>

          {/* no contact 3+ days */}
          <Section title={t("rep.noContact")}>
            {d.rates.noContact3Days.length === 0 ? (
              <EmptyState title={t("rep.noContact")} hint={t("rep.noContactHint")} icon={PhoneOff} />
            ) : (
              <>
                <p className="pb-2 text-xs text-muted-foreground">{t("rep.noContactHint")}</p>
                <div className="max-h-96 overflow-y-auto [scrollbar-width:thin]">
                  <div className="space-y-1">
                    {d.rates.noContact3Days.map((item) => (
                      <button
                        key={item.lead.id}
                        type="button"
                        onClick={() => nav.go("leads", { leadId: item.lead.id })}
                        className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{item.lead.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {t("rep.lastContact")}: {item.lastContactAt ? fmtDateTime(item.lastContactAt) : t("rep.never")}
                          </span>
                        </span>
                        <StageBadge stage={item.lead.stage} />
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </Section>

          {/* per-sales table */}
          <Section title={t("rep.perSales")}>
            {d.perSales.length === 0 ? (
              <EmptyState title={t("rep.noLeads")} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[110px]">{t("c.name")}</TableHead>
                    <TableHead className="text-right">{t("rep.leadsCol")}</TableHead>
                    <TableHead className="text-right">{t("rep.callsToday")}</TableHead>
                    <TableHead className="text-right">{t("rep.answeredToday")}</TableHead>
                    <TableHead className="text-right">{t("c.overdue")}</TableHead>
                    <TableHead className="text-right">{t("rep.visitsTomorrowCol")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.perSales.map((s) => (
                    <TableRow key={s.userId}>
                      <TableCell className="font-medium">{s.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNum(s.leads)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNum(s.callsToday)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNum(s.answeredToday)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {s.overdueFollowUps > 0 ? (
                          <span className="font-semibold text-rose-600">{fmtNum(s.overdueFollowUps)}</span>
                        ) : (
                          <span className="tabular-nums">{fmtNum(s.overdueFollowUps)}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNum(s.visitsTomorrow)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
