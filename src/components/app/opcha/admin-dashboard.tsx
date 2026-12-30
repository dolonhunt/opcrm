"use client";
// OP CHA — the operation lead's dashboard: every lead in one place. KPIs,
// the full stage funnel (first contact → close), per-salesperson
// performance, and the wasted-lead review queue (confirm or restore).
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Check, RotateCcw, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { LEAD_STAGES, WASTED_REASONS } from "@/lib/opcha/types";
import type { LeadStage, WastedReason } from "@/lib/opcha/types";
import { prettyPhone } from "@/lib/opcha/phone";
import { useOpchaNav } from "./nav";
import {
  EmptyState,
  Section,
  SkeletonRows,
  StageBadge,
  WastedBadge,
} from "./ui-bits";
import { toastApiError } from "./seven-point";

interface StatsBundle {
  kpis: {
    totalLeads: number;
    new: number;
    active: number;
    converted: number;
    lost: number;
    priority: number;
    unassigned: number;
    overdue: number;
    wastedPending: number;
    wastedConfirmed: number;
    uploadedToday: number;
    conversionRate: number;
  };
  funnel: { stage: LeadStage; count: number }[];
  perSales: {
    userId: string;
    name: string;
    leads: number;
    calls7d: number;
    answered7d: number;
    converted: number;
    lost: number;
    overdue: number;
    wastedPending: number;
    wastedTotal: number;
  }[];
  wastedQueue: {
    id: string;
    name: string;
    phone: string;
    stage: LeadStage;
    ownerId: string | null;
    ownerName: string | null;
    wastedReason: string | null;
    wastedAt: string | null;
  }[];
}

const FUNNEL_COLOR: Record<LeadStage, string> = {
  new: "bg-slate-400",
  contacted: "bg-teal-500",
  interested: "bg-amber-500",
  visit_scheduled: "bg-cyan-500",
  visited: "bg-green-600",
  negotiation: "bg-orange-500",
  converted: "bg-emerald-600",
  lost: "bg-rose-500",
};

function KpiTile({ label, value, tone, onClick }: { label: string; value: number | string; tone?: string; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col rounded-xl border bg-background px-3 py-2.5 text-left transition-colors ${
        onClick ? "hover:bg-muted/60 active:bg-muted" : "cursor-default"
      }`}
    >
      <span className={`text-xl font-bold tabular-nums leading-7 ${tone ?? ""}`}>{value}</span>
      <span className="text-[11px] font-medium text-muted-foreground leading-4">{label}</span>
    </button>
  );
}

function reasonLabel(reason: string | null): string | null {
  if (!reason) return null;
  const key = reason.split(":")[0] as WastedReason;
  return (WASTED_REASONS as readonly string[]).includes(key) ? key : null;
}

export function AdminDashScreen() {
  const { t, fmtDate } = useI18n();
  const nav = useOpchaNav();
  const [data, setData] = useState<StatsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api<StatsBundle>("/stats"));
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  /* wasted review decision: confirmed keeps it wasted, restored puts the
   * lead back into the active book */
  async function review(id: string, decision: "confirmed" | "restored") {
    setReviewing(id);
    try {
      await api(`/leads/${id}`, { method: "PATCH", json: { wastedReview: decision } });
      toast.success(decision === "confirmed" ? t("l.wastedConfirmed") : t("l.wastedRestored"));
      void load();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setReviewing(null);
    }
  }

  if (loading && !data) return <SkeletonRows rows={6} />;
  if (!data) return <EmptyState title={t("c.error")} />;

  const k = data.kpis;
  const maxFunnel = Math.max(1, ...data.funnel.map((f) => f.count));

  return (
    <div className="space-y-4">
      {/* KPI row — every lead in the book at a glance */}
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-4">
        <KpiTile label={t("d.allLeads")} value={k.totalLeads} onClick={() => nav.go("leads")} />
        <KpiTile label={t("d.newLeads")} value={k.new} onClick={() => nav.go("leads", { filter: { stage: "new" } })} />
        <KpiTile label={t("d.active")} value={k.active} tone="text-teal-700" />
        <KpiTile label={t("d.converted")} value={k.converted} tone="text-emerald-700" />
        <KpiTile label={t("d.lost")} value={k.lost} tone="text-rose-700" />
        <KpiTile label={t("d.overdue")} value={k.overdue} tone="text-rose-600" onClick={() => nav.go("leads", { filter: { overdue: true } })} />
        <KpiTile label={t("d.wastedPending")} value={k.wastedPending} tone="text-amber-700" onClick={() => nav.go("leads", { filter: { wasted: true } })} />
        <KpiTile label={t("d.unassigned")} value={k.unassigned} onClick={() => nav.go("leads", { filter: { owner: "none" } })} />
      </div>

      {/* stage funnel: first contact to end */}
      <Section title={t("d.funnel")}>
        <div className="space-y-1.5">
          {data.funnel.map((f) => (
            <button
              key={f.stage}
              type="button"
              className="flex w-full items-center gap-2 text-left"
              onClick={() => nav.go("leads", { filter: { stage: f.stage } })}
            >
              <span className="w-28 shrink-0 text-[11px] font-medium text-muted-foreground sm:w-32">
                {t(`lead.stage_${f.stage}`)}
              </span>
              <span className="h-4 flex-1 overflow-hidden rounded-full bg-muted">
                <span
                  className={`block h-full rounded-full ${FUNNEL_COLOR[f.stage]}`}
                  style={{ width: `${Math.max(3, (100 * f.count) / maxFunnel)}%` }}
                />
              </span>
              <span className="w-8 shrink-0 text-right text-xs font-bold tabular-nums">{f.count}</span>
            </button>
          ))}
        </div>
      </Section>

      {/* wasted review queue */}
      <Section
        title={`${t("l.wastedQueue")}${data.wastedQueue.length > 0 ? ` (${data.wastedQueue.length})` : ""}`}
      >
        {data.wastedQueue.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">{t("l.wastedQueueHint")}</p>
        ) : (
          <div className="space-y-2">
            {data.wastedQueue.map((w) => {
              const rk = reasonLabel(w.wastedReason);
              return (
                <div key={w.id} className="rounded-xl border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => nav.go("leads", { leadId: w.id })}
                    >
                      <p className="truncate text-sm font-medium">{w.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {prettyPhone(w.phone)} · {t("l.wastedBy")}: {w.ownerName ?? t("l.unassigned")}
                        {w.wastedAt ? ` · ${fmtDate(w.wastedAt)}` : ""}
                      </p>
                    </button>
                    <div className="flex gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 gap-1 px-2.5 text-xs text-rose-700"
                        disabled={reviewing === w.id}
                        onClick={() => void review(w.id, "confirmed")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {t("l.confirmWasted")}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 gap-1 px-2.5 text-xs text-teal-700"
                        disabled={reviewing === w.id}
                        onClick={() => void review(w.id, "restored")}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t("l.restoreLead")}
                      </Button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <StageBadge stage={w.stage} />
                    {rk ? <WastedBadge review="pending" /> : null}
                    <span className="text-xs text-muted-foreground">
                      {rk ? t(`l.wreason_${rk}`) : w.wastedReason ?? "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      {/* sales performance */}
      <Section title={t("d.salesPerformance")}>
        {data.perSales.length === 0 ? (
          <p className="py-2 text-xs text-muted-foreground">{t("d.noSales")}</p>
        ) : (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[560px] border-separate border-spacing-0 px-1 text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="pb-2 pr-3 font-semibold">{t("d.thName")}</th>
                  <th className="pb-2 pr-3 text-right font-semibold">{t("d.thLeads")}</th>
                  <th className="pb-2 pr-3 text-right font-semibold">{t("d.calls7d")}</th>
                  <th className="pb-2 pr-3 text-right font-semibold">{t("d.thAnswered")}</th>
                  <th className="pb-2 pr-3 text-right font-semibold">{t("d.thConverted")}</th>
                  <th className="pb-2 pr-3 text-right font-semibold">{t("d.thOverdue")}</th>
                  <th className="pb-2 text-right font-semibold">{t("d.thWasted")}</th>
                </tr>
              </thead>
              <tbody>
                {data.perSales.map((s) => (
                  <tr key={s.userId} className="border-t">
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                        onClick={() => nav.go("leads", { filter: { owner: s.userId } })}
                      >
                        {s.name}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{s.leads}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{s.calls7d}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{s.answered7d}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-emerald-700">{s.converted}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-rose-600">{s.overdue}</td>
                    <td className="py-2.5 text-right tabular-nums text-amber-700">
                      {s.wastedPending > 0 ? `${s.wastedPending} / ${s.wastedTotal}` : s.wastedTotal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Card>
        <CardContent className="flex items-center justify-between gap-2 py-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden />
            {t("l.priority")}: {k.priority}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={() => void load()}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            {t("c.refresh")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
