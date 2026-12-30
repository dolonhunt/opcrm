"use client";
// OP CHA v2 — Pipeline board: the operation lead's flow command center and
// the sales rep's personal board. Shows the whole lead journey (New →
// Contacted → … → Converted/Lost) as a stage rail with live counts, a
// filtered lead list (admin = ALL leads with owner; sales = assigned only),
// overdue / unassigned quick filters and — for the operation lead — a
// per-salesperson tracking strip that drills into any rep's book, so no lead
// can sit forgotten. Tap a lead to open its full journey timeline.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronRight,
  Inbox,
  Phone,
  Search,
  Star,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/opcha/client";
import { prettyPhone } from "@/lib/opcha/phone";
import { dhakaToday } from "@/lib/opcha/time";
import { useI18n } from "@/lib/opcha/i18n";
import { FINAL_STAGES, LEAD_STAGES } from "@/lib/opcha/types";
import type { Interest, LeadStage } from "@/lib/opcha/types";
import { EmptyState, InterestBadge, PageBar, Section, StageBadge } from "./ui-bits";
import { type LeadDetail } from "./seven-point";
import { useOpchaNav } from "./nav";
import type { ScreenProps } from "./shared";

/* ---------------- local DTOs ---------------- */

interface ListResponse {
  items: LeadDetail[];
  total: number;
  page: number;
  pageSize: number;
  stageCounts: Record<string, number>;
}

interface PerSales {
  userId: string;
  name: string;
  leads: number;
  callsToday: number;
  answeredToday: number;
  overdueFollowUps: number;
  visitsTomorrow: number;
}

interface LeadStats {
  rates: {
    conversionRate: number;
    noContact3Days: {
      lead: { id: string; name: string; stage: LeadStage; interest: Interest | null; ownerId: string | null };
      lastContactAt: string | null;
    }[];
  };
  perSales: PerSales[];
}

/* ---------------- stage visuals (single color truth for the rail) ---------------- */

const STAGE_DOT: Record<LeadStage, string> = {
  new: "bg-slate-400",
  contacted: "bg-teal-500",
  interested: "bg-amber-500",
  visit_scheduled: "bg-cyan-500",
  visited: "bg-green-500",
  negotiation: "bg-orange-500",
  converted: "bg-emerald-600",
  lost: "bg-rose-500",
};

const STAGE_TOP: Record<LeadStage, string> = {
  new: "border-t-slate-300",
  contacted: "border-t-teal-400",
  interested: "border-t-amber-400",
  visit_scheduled: "border-t-cyan-400",
  visited: "border-t-green-500",
  negotiation: "border-t-orange-400",
  converted: "border-t-emerald-500",
  lost: "border-t-rose-400",
};

const isAdmin = (role: string) => role === "admin" || role === "ops";

/* ---------------- stage rail: the 1st-to-end flow ---------------- */

function StageRail({
  stageCounts,
  selected,
  onSelect,
}: {
  stageCounts: Record<string, number>;
  selected: string;
  onSelect: (s: string) => void;
}) {
  const { t } = useI18n();
  const stages = LEAD_STAGES as readonly LeadStage[];
  return (
    <div className="overflow-x-auto pb-1 [scrollbar-width:thin]">
      <ol className="flex min-w-max items-stretch gap-1.5">
        {stages.map((s, i) => {
          const count = stageCounts[s] ?? 0;
          const active = selected === s;
          return (
            <li key={s} className="flex items-stretch">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(active ? "" : s)}
                className={`flex w-[96px] flex-col justify-between rounded-xl border border-t-[3px] bg-background px-2 py-2 text-left transition-all ${
                  STAGE_TOP[s]
                } ${
                  active
                    ? "ring-2 ring-emerald-500/60 shadow-sm"
                    : "hover:shadow-sm"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${STAGE_DOT[s]}`} aria-hidden />
                  <span className="line-clamp-2 text-[11px] font-medium leading-3.5 text-muted-foreground">
                    {t(`lead.stage_${s}`)}
                  </span>
                </span>
                <span className="mt-1 flex items-baseline gap-1">
                  <span className={`text-xl font-bold tabular-nums ${active ? "text-emerald-700" : ""}`}>
                    {count}
                  </span>
                </span>
              </button>
              {i < stages.length - 1 ? (
                <span className="mx-0.5 flex items-center text-muted-foreground/50" aria-hidden>
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------------- filter chip row ---------------- */

function FilterChip({
  active,
  label,
  tone = "default",
  icon: Icon,
  onClick,
}: {
  active: boolean;
  label: string;
  tone?: "default" | "warn" | "info";
  icon?: typeof Star;
  onClick: () => void;
}) {
  const toneCls =
    tone === "warn"
      ? "border-rose-500/40 bg-rose-500/10 text-rose-700"
      : tone === "info"
        ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-700"
        : "border-emerald-600 bg-emerald-600/10 text-emerald-700";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition-colors ${
        active ? toneCls : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
      }`}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden /> : null}
      {label}
    </button>
  );
}

/* ---------------- lead card ---------------- */

function PipelineLeadCard({
  lead,
  showOwner,
  onOpen,
}: {
  lead: LeadDetail;
  showOwner: boolean;
  onOpen: () => void;
}) {
  const { t, fmtDate } = useI18n();
  const overdue =
    Boolean(lead.nextFollowUpAt) &&
    new Date(lead.nextFollowUpAt as string).getTime() < Date.now() &&
    !FINAL_STAGES.includes(lead.stage);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-stretch overflow-hidden rounded-xl border bg-background text-left shadow-sm transition-shadow hover:shadow-md"
    >
      <span className={`w-1.5 shrink-0 ${STAGE_DOT[lead.stage]}`} aria-hidden />
      <span className="min-w-0 flex-1 px-3 py-2.5">
        <span className="flex items-center gap-1">
          {lead.priority ? (
            <Star className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" aria-hidden />
          ) : null}
          <span className="truncate text-sm font-semibold">{lead.name?.trim() || prettyPhone(lead.phone)}</span>
          <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">
            {prettyPhone(lead.phone)}
          </span>
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <StageBadge stage={lead.stage} />
          {lead.interest ? <InterestBadge interest={lead.interest} /> : null}
          <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground" title={t("l.attemptsN", { n: lead.attempts })}>
            <Phone className="h-3 w-3" aria-hidden />
            {lead.attempts}
          </span>
          {lead.nextFollowUpAt ? (
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] ${
                overdue ? "bg-rose-500/15 font-semibold text-rose-700" : "bg-muted text-muted-foreground"
              }`}
            >
              {t("l.followUp")}: {fmtDate(lead.nextFollowUpAt, true)}
              {overdue ? " ⚠" : ""}
            </span>
          ) : null}
          {showOwner ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              <UserRound className="h-3 w-3" aria-hidden />
              {lead.ownerName ?? t("l.unassigned")}
            </span>
          ) : null}
        </span>
      </span>
      <span className="flex items-center pr-2 text-muted-foreground/60" aria-hidden>
        <ChevronRight className="h-4 w-4" />
      </span>
    </button>
  );
}

/* ---------------- sales tracking card (operation lead) ---------------- */

function SalesTrackCard({ s, active, onClick }: { s: PerSales; active: boolean; onClick: () => void }) {
  const { t } = useI18n();
  const initials = s.name.trim().slice(0, 2).toUpperCase();
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all ${
        active ? "border-emerald-500 bg-emerald-500/5 shadow-sm" : "bg-background hover:shadow-sm"
      }`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-xs font-bold text-white">
        {initials}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold">{s.name}</span>
          {s.overdueFollowUps > 0 ? (
            <span className="shrink-0 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-700">
              ⚠ {s.overdueFollowUps}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          <span>{t("rep.leadsCol")}: <b className="tabular-nums text-foreground">{s.leads}</b></span>
          <span>{t("rep.callsToday")}: <b className="tabular-nums text-foreground">{s.callsToday}</b></span>
          <span>{t("rep.answeredToday")}: <b className="tabular-nums text-foreground">{s.answeredToday}</b></span>
          <span>{t("rep.visitsTomorrowCol")}: <b className="tabular-nums text-foreground">{s.visitsTomorrow}</b></span>
        </span>
      </span>
    </button>
  );
}

/* ---------------- screen ---------------- */

export function PipelineScreen({ user }: ScreenProps) {
  const { t, fmtDateTime } = useI18n();
  const nav = useOpchaNav();
  const admin = isAdmin(user.role);

  const [stage, setStage] = useState("");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [owner, setOwner] = useState(""); // "" all | "none" unassigned | userId
  const [page, setPage] = useState(1);
  const [nonce, setNonce] = useState(0);

  const [list, setList] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<LeadStats | null>(null);
  const [error, setError] = useState(false);

  // debounce search
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQ(q.trim()), 350);
    return () => clearTimeout(id);
  }, [q]);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (stage) params.set("stage", stage);
      if (debouncedQ) params.set("q", debouncedQ);
      if (overdueOnly) params.set("overdue", "1");
      if (owner) params.set("owner", owner);
      params.set("page", String(page));
      const data = await api<ListResponse>(`/leads?${params.toString()}`);
      setList(data);
      setError(false);
    } catch {
      setError(true);
      toast.error(t("c.error"));
    } finally {
      setLoading(false);
    }
  }, [stage, debouncedQ, overdueOnly, owner, page, nonce, t]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  useEffect(() => {
    if (!admin) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await api<LeadStats>(`/stats?scope=leads&date=${dhakaToday()}`);
        if (!cancelled) setStats(data);
      } catch {
        /* stats are optional decoration */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [admin, nonce]);

  const stageCounts = list?.stageCounts ?? {};
  const total = useMemo(() => Object.values(stageCounts).reduce((a, b) => a + b, 0), [stageCounts]);
  const open = useMemo(
    () =>
      (LEAD_STAGES as readonly LeadStage[])
        .filter((s) => !FINAL_STAGES.includes(s))
        .reduce((a, s) => a + (stageCounts[s] ?? 0), 0),
    [stageCounts],
  );
  const overdueCount = stats?.perSales.reduce((a, s) => a + s.overdueFollowUps, 0) ?? 0;

  const ownerName = owner && owner !== "none" ? stats?.perSales.find((s) => s.userId === owner)?.name : null;

  return (
    <div className="space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight">{t("nav.pipeline")}</h1>
          <p className="text-xs text-muted-foreground">{admin ? t("p.subAdmin") : t("p.subSales")}</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              admin ? "bg-emerald-600/10 text-emerald-700" : "bg-amber-600/10 text-amber-700"
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" aria-hidden />
            {t(`role.${user.role}`)}
          </span>
        </div>
      </div>

      {/* hero card: totals + flow rail */}
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3 text-white">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-white/80">{t("p.openLeads")}</p>
              <p className="text-3xl font-bold leading-none tabular-nums">{open}</p>
            </div>
            <div className="flex items-center gap-4 text-right">
              <div>
                <p className="text-[11px] text-white/80">{t("c.total")}</p>
                <p className="text-lg font-bold leading-none tabular-nums">{total}</p>
              </div>
              {stats ? (
                <div>
                  <p className="text-[11px] text-white/80">{t("rep.conversionRate")}</p>
                  <p className="text-lg font-bold leading-none tabular-nums">{stats.rates.conversionRate}%</p>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <CardContent className="pt-3">
          <p className="pb-2 text-[11px] text-muted-foreground">{t("p.stageHint")}</p>
          {loading && !list ? (
            <Skeleton className="h-20 w-full rounded-xl" />
          ) : (
            <StageRail stageCounts={stageCounts} selected={stage} onSelect={(s) => { setStage(s); setPage(1); }} />
          )}
        </CardContent>
      </Card>

      {/* search + quick filters */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            placeholder={t("l.searchPh")}
            className="h-11 pl-9"
            aria-label={t("l.searchPh")}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <FilterChip
            active={!stage && !overdueOnly && !owner}
            label={t("c.all")}
            onClick={() => { setStage(""); setOverdueOnly(false); setOwner(""); setPage(1); }}
          />
          <FilterChip
            active={overdueOnly}
            label={overdueCount > 0 ? `${t("p.overdueFUp")} · ${overdueCount}` : t("p.overdueFUp")}
            tone="warn"
            icon={AlertTriangle}
            onClick={() => { setOverdueOnly(!overdueOnly); setPage(1); }}
          />
          {admin ? (
            <>
              <FilterChip
                active={owner === "none"}
                label={t("p.unassigned")}
                tone="info"
                icon={Inbox}
                onClick={() => { setOwner(owner === "none" ? "" : "none"); setPage(1); }}
              />
              {owner && owner !== "none" && ownerName ? (
                <button
                  type="button"
                  onClick={() => setOwner("")}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-700"
                >
                  {ownerName}
                  <X className="h-3 w-3" aria-hidden />
                </button>
              ) : null}
            </>
          ) : null}
          {admin && owner === "none" ? (
            <Button
              size="sm"
              className="h-8 rounded-full px-3 text-xs"
              onClick={() => nav.go("leads")}
            >
              {t("p.assignNow")}
            </Button>
          ) : null}
        </div>
      </div>

      {/* lead list for current stage */}
      <Section
        title={stage ? t(`lead.stage_${stage}`) : t("nav.leads")}
        right={<span className="text-xs tabular-nums text-muted-foreground">{list ? `${list.total}` : ""}</span>}
      >
        {loading && !list ? (
          <div className="space-y-2">
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
          </div>
        ) : error ? (
          <EmptyState title={t("c.error")} />
        ) : !list || list.items.length === 0 ? (
          <EmptyState title={t("l.empty")} hint={t("l.emptyHint")} />
        ) : (
          <div className="space-y-2">
            {list.items.map((lead) => (
              <PipelineLeadCard
                key={lead.id}
                lead={lead}
                showOwner={admin}
                onOpen={() => nav.go("leads", { leadId: lead.id })}
              />
            ))}
            <PageBar
              page={list.page}
              total={list.total}
              pageSize={list.pageSize}
              onPage={(p) => setPage(p)}
            />
          </div>
        )}
      </Section>

      {/* per-sales tracking — operation lead only */}
      {admin && stats ? (
        <Section title={t("p.salesTrack")}>
          <p className="pb-2 text-[11px] text-muted-foreground">{t("p.salesTrackHint")}</p>
          {stats.perSales.length === 0 ? (
            <EmptyState title={t("rep.noLeads")} />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {stats.perSales.map((s) => (
                <SalesTrackCard
                  key={s.userId}
                  s={s}
                  active={owner === s.userId}
                  onClick={() => { setOwner(owner === s.userId ? "" : s.userId); setPage(1); }}
                />
              ))}
            </div>
          )}
        </Section>
      ) : null}

      {/* no-contact 3+ days — operation lead only */}
      {admin && stats && stats.rates.noContact3Days.length > 0 ? (
        <Section title={t("rep.noContact")}>
          <p className="pb-2 text-[11px] text-muted-foreground">{t("rep.noContactHint")}</p>
          <div className="max-h-80 space-y-1 overflow-y-auto [scrollbar-width:thin]">
            {stats.rates.noContact3Days.map((item) => (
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
        </Section>
      ) : null}

      {/* refresh */}
      <div className="flex justify-center pb-2">
        <Button variant="outline" className="h-10" onClick={() => setNonce((n) => n + 1)}>
          {t("c.refresh")}
        </Button>
      </div>
    </div>
  );
}
