"use client";
// OP CHA — the Leads workhorse screen, organised around the rep's day: four
// KPI cards (today's assigned / total / follow-ups today / overdue) that act
// as filters, then ONE toolbar row — quick-view tabs (Today's Follow-ups,
// New Today, Overdue, Priority: work queues, not attributes), a Stage
// dropdown and a single Filters button (behind it: temperature, call result,
// wasted, the follow-up window and owner for admins) — active filters show
// as removable chips + Clear all, and rows are built for action (tap-to-call
// + Open into the guided flow). The
// detail view carries the stage stepper, the 7-point card, call timeline,
// guarded updates, the wasted-lead mark/review card and owner reassignment.
// Deep-links from other screens via useOpchaNav().leadId / .filter. Filters
// persist per user (localStorage), mirror into the URL (shareable + back
// button) and default to Today's Follow-ups. Day windows are Asia/Dhaka and
// computed on the server (shared builders in lib/opcha/lead-queries.ts).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Inbox,
  MessageCircle,
  Phone,
  PhoneCall,
  PlusCircle,
  Search,
  SlidersHorizontal,
  Square,
  SquareCheckBig,
  Star,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "@/lib/opcha/client";
import { prettyPhone } from "@/lib/opcha/phone";
import { useI18n } from "@/lib/opcha/i18n";
import { DHAKA_TZ, isValidDateStr } from "@/lib/opcha/time";
import {
  CALL_OUTCOMES,
  FINAL_STAGES,
  INTERESTS,
  LEAD_STAGES,
  VISIT_STATUSES,
  WASTED_REASONS,
} from "@/lib/opcha/types";
import type { Call, LeadStage, Paged, PublicUser, VisitStatus, WastedReason } from "@/lib/opcha/types";
import {
  EmptyState,
  InterestBadge,
  OutcomeBadge,
  PageBar,
  Section,
  SkeletonRows,
  WastedBadge,
  StageBadge,
} from "./ui-bits";
import type { ScreenProps } from "./shared";
import { useOpchaNav } from "./nav";
import { LogCallSheet } from "./log-call-sheet";
import { LeadSteps } from "./lead-steps";
import { SevenPointCard, toastApiError, type LeadDetail } from "./seven-point";

interface UserLite {
  id: string;
  name: string;
  role: string;
}

interface HistoryEntry {
  id: string;
  at: string;
  byId: string | null;
  byName: string;
  action: string;
  diff: { field: string; from: string | null; to: string | null }[];
}

interface DetailBundle {
  lead: LeadDetail;
  calls: (Call & { byName: string })[];
  history?: HistoryEntry[];
  names: Record<string, { name: string; role: string }>;
}

/** List response = the paged daily-focus list. */
type ListResponse = Paged<LeadDetail>;

/** GET /leads/summary — the four header KPI counts, computed server-side
 * with the same WHERE builders the list uses (lib/opcha/lead-queries.ts). */
interface Summary {
  todayAssigned: number;
  total: number;
  followupsToday: number;
  overdue: number;
}

/* ---------------- the compact filter model ----------------
 * One flat object drives the list, the URL, localStorage and the chips.
 * followup "upto_today" is the hidden default-tab window (overdue + today);
 * the Follow-up dropdown (inside the Filters popover) offers today /
 * overdue / tomorrow / week / custom. */

const FOLLOWUP_UI = ["today", "overdue", "tomorrow", "week", "custom"] as const;

/** The four quick views shown as tabs in the single toolbar row — they are
 * work queues (what to work through next), not lead attributes. Overdue and
 * Priority live here; temperature, call result and wasted are attributes
 * and stay behind the Filters button. */
type QuickView = "followups" | "new" | "overdue" | "priority";

const QUICK_VIEW_DEFS: { id: QuickView; labelKey: string; icon: typeof CalendarClock }[] = [
  { id: "followups", labelKey: "lf.tabFup", icon: CalendarClock },
  { id: "new", labelKey: "lf.tabNew", icon: UserPlus },
  { id: "overdue", labelKey: "c.overdue", icon: AlertTriangle },
  { id: "priority", labelKey: "l.priority", icon: Star },
];

interface F {
  q: string;
  stage: string;
  followup: "" | (typeof FOLLOWUP_UI)[number] | "upto_today";
  fuFrom: string; // custom window start (YYYY-MM-DD)
  fuTo: string; // custom window end (YYYY-MM-DD)
  assigned: "" | "today";
  owner: string; // "" | "none" | user id (admin only)
  interest: string;
  outcome: string;
  priority: boolean;
  wasted: boolean;
}

/** The default view — opens on Today's Follow-ups, no clicks needed. */
const DEFAULT_F: F = {
  q: "",
  stage: "",
  followup: "upto_today",
  fuFrom: "",
  fuTo: "",
  assigned: "",
  owner: "",
  interest: "",
  outcome: "",
  priority: false,
  wasted: false,
};

/** Blank = "no filters at all" (the Total Leads card view). */
const BLANK_F: F = { ...DEFAULT_F, followup: "" };

const FILTER_URL_KEYS = [
  "q",
  "stage",
  "followup",
  "fuFrom",
  "fuTo",
  "assigned",
  "owner",
  "interest",
  "outcome",
  "priority",
  "wasted",
  "page",
] as const;

/** Serialise filters (+ page) into URL query params. */
function filtersToParams(f: F, page = 1): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.stage) p.set("stage", f.stage);
  if (f.followup) p.set("followup", f.followup);
  if (f.followup === "custom") {
    if (f.fuFrom) p.set("fuFrom", f.fuFrom);
    if (f.fuTo) p.set("fuTo", f.fuTo);
  }
  if (f.assigned) p.set("assigned", f.assigned);
  if (f.owner) p.set("owner", f.owner);
  if (f.interest) p.set("interest", f.interest);
  if (f.outcome) p.set("outcome", f.outcome);
  if (f.priority) p.set("priority", "1");
  if (f.wasted) p.set("wasted", "1");
  if (page > 1) p.set("page", String(page));
  return p;
}

/** Parse filters back from URL query params (invalid values fall back).
 * Seeds from BLANK_F, not DEFAULT_F: a URL that doesn't mention followup
 * means "no follow-up window", never "overdue + today" — otherwise
 * ?assigned=today would wrongly inherit the default tab's window too. */
function paramsToF(p: URLSearchParams): F {
  const f: F = { ...BLANK_F };
  f.q = p.get("q") ?? "";
  const stage = p.get("stage");
  if (stage && (LEAD_STAGES as readonly string[]).includes(stage)) f.stage = stage;
  const fu = p.get("followup");
  if (fu && (fu === "upto_today" || (FOLLOWUP_UI as readonly string[]).includes(fu))) {
    f.followup = fu as F["followup"];
  }
  const fuFrom = p.get("fuFrom");
  if (isValidDateStr(fuFrom)) f.fuFrom = fuFrom;
  const fuTo = p.get("fuTo");
  if (isValidDateStr(fuTo)) f.fuTo = fuTo;
  if (f.followup === "custom" && !f.fuFrom && !f.fuTo) f.followup = "";
  if (p.get("assigned") === "today") f.assigned = "today";
  const owner = p.get("owner");
  if (owner) f.owner = owner;
  const interest = p.get("interest");
  if (interest && (INTERESTS as readonly string[]).includes(interest)) f.interest = interest;
  const outcome = p.get("outcome");
  if (outcome && (CALL_OUTCOMES as readonly string[]).includes(outcome)) f.outcome = outcome;
  f.priority = p.get("priority") === "1";
  f.wasted = p.get("wasted") === "1";
  return f;
}

/** Boot: explicit URL params win (shareable links), then the user's saved
 * filters, then the default view. Returns null during SSR. */
function bootFilters(userId: string): { f: F; page: number } | null {
  if (typeof window === "undefined") return null;
  const url = new URLSearchParams(window.location.search);
  if (FILTER_URL_KEYS.some((k) => url.has(k))) {
    return { f: paramsToF(url), page: Math.max(1, Number(url.get("page")) || 1) };
  }
  try {
    const saved = window.localStorage.getItem(`opcha.leads.filters.${userId}`);
    if (saved) return { f: paramsToF(new URLSearchParams(saved)), page: 1 };
  } catch {
    /* storage unavailable */
  }
  return { f: DEFAULT_F, page: 1 };
}

/** Is this filter state the "no filters at all" view? */
function isBlankF(f: F): boolean {
  return !f.q && !f.stage && !f.followup && !f.assigned && !f.owner && !f.interest && !f.outcome && !f.priority && !f.wasted;
}

/* ---------------- pill filter row (image-style) ---------------- */

/** Capsule filter pill; selected = filled teal, unselected = outline. */
function FilterPill({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-all active:scale-95 ${
        active
          ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/30"
          : "border bg-background text-muted-foreground hover:border-emerald-600/40 hover:text-foreground"
      }`}
    >
      {label}
      {count !== undefined && count > 0 ? (
        <span className={`text-[11px] font-semibold tabular-nums ${active ? "text-emerald-100" : "text-muted-foreground/80"}`}>
          {count}
        </span>
      ) : null}
    </button>
  );
}

/* ---------------- daily-focus list pieces ---------------- */

/** Daily-focus KPI card — clicking it applies that exact filter view. */
function KpiCard({
  label,
  value,
  icon: Icon,
  active,
  danger,
  onClick,
}: {
  label: string;
  value: number | null;
  icon: typeof Users;
  active: boolean;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-[76px] flex-col items-start justify-between gap-1 rounded-xl border p-2.5 text-left transition-all active:scale-[0.98] ${
        active
          ? "border-emerald-600 bg-emerald-600/10 shadow-sm"
          : danger && (value ?? 0) > 0
            ? "border-rose-500/40 bg-rose-500/5 hover:border-rose-500/70"
            : "bg-background hover:border-emerald-600/40"
      }`}
    >
      <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </span>
      <span
        className={`text-2xl font-bold leading-7 tabular-nums ${
          danger && (value ?? 0) > 0 ? "text-rose-600" : active ? "text-emerald-700" : ""
        }`}
      >
        {value === null ? "–" : value}
      </span>
    </button>
  );
}

/** One follow-up work row: name, phone, tap-to-call, the follow-up time,
 * the last call outcome and an explicit Open link into the guided flow. */
function FocusRow({
  lead,
  showOwner,
  selectMode,
  selected,
  onToggle,
  onOpen,
}: {
  lead: LeadDetail;
  showOwner: boolean;
  selectMode: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const { t, fmtDateTime } = useI18n();
  const overdue =
    Boolean(lead.nextFollowUpAt) &&
    !FINAL_STAGES.includes(lead.stage) &&
    !lead.wasted &&
    new Date(lead.nextFollowUpAt as string).getTime() < Date.now();

  const timeChip = lead.nextFollowUpAt ? (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
        overdue ? "border-rose-500/30 bg-rose-500/10 text-rose-700" : "border-border text-muted-foreground"
      }`}
    >
      <CalendarClock className="h-3 w-3" aria-hidden />
      {fmtDateTime(lead.nextFollowUpAt)}
    </span>
  ) : lead.assignedAt ? (
    <span className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs text-muted-foreground">
      <UserPlus className="h-3 w-3" aria-hidden />
      {fmtDateTime(lead.assignedAt)}
    </span>
  ) : null;

  const info = (
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1 truncate text-sm font-medium">
        {lead.priority ? (
          <Star className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" aria-hidden />
        ) : null}
        <span className="truncate">{lead.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{prettyPhone(lead.phone)}</span>
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {timeChip}
        {lead.lastCallOutcome ? <OutcomeBadge outcome={lead.lastCallOutcome} /> : null}
        <StageBadge stage={lead.stage} />
        {lead.interest ? <InterestBadge interest={lead.interest} /> : null}
        {lead.wasted ? <WastedBadge review={lead.wastedReview} /> : null}
        {showOwner ? (
          <span className="ml-auto max-w-[40%] truncate text-xs text-muted-foreground">
            {lead.ownerName ?? t("l.unassigned")}
          </span>
        ) : null}
      </div>
    </div>
  );

  if (selectMode) {
    return (
      <div className="flex items-center gap-3 px-3 py-2.5">
        <Checkbox checked={selected} onCheckedChange={() => onToggle()} aria-label={lead.name} />
        <button
          type="button"
          className="flex min-h-[56px] flex-1 items-center text-left"
          onClick={() => onToggle()}
        >
          {info}
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1 px-2 py-2.5">
      <button
        type="button"
        className="flex min-h-[64px] min-w-0 flex-1 items-center rounded-lg px-1 text-left transition-colors hover:bg-muted/50 active:bg-muted"
        onClick={() => onOpen()}
      >
        {info}
      </button>
      <Button
        asChild
        variant="ghost"
        size="icon"
        className="h-10 w-10 shrink-0 text-emerald-700"
        aria-label={`${t("l.call")} ${lead.name}`}
      >
        <a href={`tel:${lead.id}`}>
          <PhoneCall className="h-5 w-5" aria-hidden />
        </a>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-10 shrink-0 px-2 text-sm font-semibold text-emerald-700"
        onClick={() => onOpen()}
      >
        {t("c.open")}
      </Button>
    </div>
  );
}

/* ---------------- collapsible section for the folded details ---------------- */

function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardContent className="py-3">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-2 text-sm font-semibold"
        >
          {title}
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        </button>
        {open ? <div className="pt-3">{children}</div> : null}
      </CardContent>
    </Card>
  );
}

/* ---------------- journey timeline: calls + every recorded change ---------------- */

const DIFF_LABEL: Record<string, string> = {
  stage: "l.stage",
  interest: "l.interest",
  budget: "l.budget",
  preferredArea: "l.area",
  visitDate: "l.visitDate",
  visitTime: "l.visitTime",
  visitStatus: "l.visitStatus",
  visitHostId: "l.host",
  ownerId: "l.owner",
  converted: "l.converted",
  lostReason: "l.lostReason",
  nextFollowUpAt: "l.followUp",
  note: "l.note",
};

function fmtDiffValue(
  field: string,
  v: string | null,
  names: Record<string, { name: string; role: string }>,
  t: (k: string) => string
): string {
  if (v === null || v === "") return "—";
  switch (field) {
    case "stage":
      return t(`lead.stage_${v}`);
    case "interest":
      return t(`lead.interest_${v}`);
    case "visitStatus":
      return t(`lead.visit_${v}`);
    case "converted":
      return v === "yes" ? t("c.yes") : v === "no" ? t("c.no") : v;
    case "ownerId":
    case "visitHostId":
      return names[v]?.name ?? "—";
    case "nextFollowUpAt":
      return v.slice(0, 16).replace("T", " ");
    default:
      return v;
  }
}

function JourneyTimeline({
  calls,
  history,
  names,
  createdAt,
  createdByName,
}: {
  calls: (Call & { byName: string })[];
  history?: HistoryEntry[];
  names: Record<string, { name: string; role: string }>;
  createdAt: string;
  createdByName: string | null;
}) {
  const { t, fmtDateTime } = useI18n();

  type Ev = {
    key: string;
    at: number;
    icon: typeof Phone;
    iconCls: string;
    title: string;
    byName: string | null;
    body: ReactNode;
  };

  const events: Ev[] = [];

  // lead created — always the first chapter of the journey
  events.push({
    key: "created",
    at: new Date(createdAt).getTime(),
    icon: PlusCircle,
    iconCls: "bg-teal-500/15 text-teal-600",
    title: t("j.leadCreated"),
    byName: createdByName,
    body: null,
  });

  for (const c of calls) {
    events.push({
      key: `call-${c.id}`,
      at: new Date(c.at).getTime(),
      icon: Phone,
      iconCls:
        c.outcome === "answered"
          ? "bg-emerald-500/15 text-emerald-600"
          : c.outcome === "wrong"
            ? "bg-rose-500/15 text-rose-600"
            : "bg-slate-500/10 text-slate-600",
      title: `${t("l.call")} · ${c.byName}`,
      byName: null,
      body: (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <OutcomeBadge outcome={c.outcome} />
            {c.interest ? <InterestBadge interest={c.interest} /> : null}
          </div>
          {c.note ? <p className="mt-1 text-sm">{c.note}</p> : null}
          {c.nextFollowUpAt ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden />
              {t("l.followUp")}: {fmtDateTime(c.nextFollowUpAt)}
            </p>
          ) : null}
        </>
      ),
    });
  }

  for (const h of history ?? []) {
    const stageDiff = h.diff.find((d) => d.field === "stage");
    const ownerDiff = h.diff.find((d) => d.field === "ownerId");
    let title = t("j.updated");
    let icon = Inbox;
    let iconCls = "bg-muted text-muted-foreground";
    let body: ReactNode = null;

    if (h.action === "reassign_owner" && ownerDiff) {
      title = t("j.assigned");
      icon = UserRound;
      iconCls = "bg-cyan-500/15 text-cyan-600";
      body = (
        <p className="text-sm">
          {fmtDiffValue("ownerId", ownerDiff.from, names, t)}
          <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <b>{fmtDiffValue("ownerId", ownerDiff.to, names, t)}</b>
          <span className="ml-1 text-xs text-muted-foreground">· {h.byName}</span>
        </p>
      );
    } else if (stageDiff) {
      title = t("j.stageChanged");
      icon = ArrowRight;
      iconCls = "bg-emerald-500/15 text-emerald-700";
      const rest = h.diff.filter((d) => d.field !== "stage" && d.field !== "convertedAt");
      body = (
        <div className="space-y-0.5">
          <p className="text-sm">
            {fmtDiffValue("stage", stageDiff.from, names, t)}
            <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            <b>{fmtDiffValue("stage", stageDiff.to, names, t)}</b>
            <span className="ml-1 text-xs text-muted-foreground">· {h.byName}</span>
          </p>
          {rest.map((d) => (
            <p key={d.field} className="text-xs text-muted-foreground">
              {t(DIFF_LABEL[d.field] ?? "c.edit")}: {fmtDiffValue(d.field, d.from, names, t)} →{" "}
              {fmtDiffValue(d.field, d.to, names, t)}
            </p>
          ))}
        </div>
      );
    } else {
      const rows = h.diff.filter((d) => d.field !== "convertedAt");
      body = (
        <div className="space-y-0.5">
          <p className="text-xs text-muted-foreground">{h.byName}</p>
          {rows.map((d) => (
            <p key={d.field} className="text-sm">
              <span className="text-muted-foreground">{t(DIFF_LABEL[d.field] ?? "c.edit")}: </span>
              {fmtDiffValue(d.field, d.from, names, t)}
              <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              {fmtDiffValue(d.field, d.to, names, t)}
            </p>
          ))}
        </div>
      );
    }

    events.push({
      key: `h-${h.id}`,
      at: new Date(h.at).getTime(),
      icon,
      iconCls,
      title,
      byName: null,
      body,
    });
  }

  events.sort((a, b) => b.at - a.at);

  if (events.length === 0) return <EmptyState title={t("j.noEvents")} />;

  return (
    <ol className="space-y-2">
      {events.map((ev) => {
        const Icon = ev.icon;
        return (
          <li key={ev.key} className="rounded-xl border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${ev.iconCls}`} aria-hidden>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="truncate text-sm font-medium">{ev.title}</span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {fmtDateTime(new Date(ev.at).toISOString())}
              </span>
            </div>
            {ev.body ? <div className="mt-1.5 pl-8">{ev.body}</div> : null}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------- visit scheduling block (PATCH visit fields) ---------------- */

function VisitForm({ lead, users, onSaved }: { lead: LeadDetail; users: UserLite[]; onSaved: () => void }) {
  const { t } = useI18n();
  const hostUsers = users.filter((u) => u.role === "sales" || u.role === "admin");
  const [date, setDate] = useState(lead.visitDate ?? "");
  const [time, setTime] = useState(lead.visitTime ?? "");
  const [host, setHost] = useState(lead.visitHostId ?? "");
  const [status, setStatus] = useState<VisitStatus>(lead.visitStatus ?? "planned");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api<{ lead: LeadDetail }>(`/leads/${lead.id}`, {
        method: "PATCH",
        json: {
          visitDate: date || null,
          visitTime: time || null,
          visitHostId: host || null,
          visitStatus: status || null,
        },
      });
      toast.success(t("c.saved"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section
      title={t("l.visitCard")}
      right={
        <Button className="h-10" disabled={saving} onClick={() => void save()}>
          {saving ? t("c.loading") : t("l.saveVisit")}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">{t("l.visitDate")}</Label>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 h-11"
            aria-label={t("l.visitDate")}
          />
        </div>
        <div>
          <Label className="text-xs">{t("l.visitTime")}</Label>
          <Input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="mt-1 h-11"
            aria-label={t("l.visitTime")}
          />
        </div>
        <div className="col-span-2">
          <Label className="text-xs">{t("l.host")}</Label>
          <Select value={host || undefined} onValueChange={setHost}>
            <SelectTrigger className="mt-1 h-11">
              <SelectValue placeholder={t("c.selectUser")} />
            </SelectTrigger>
            <SelectContent>
              {hostUsers.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="col-span-2">
          <Label className="text-xs">{t("l.visitStatus")}</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as VisitStatus)}>
            <SelectTrigger className="mt-1 h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VISIT_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`lead.visit_${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </Section>
  );
}

/* ---------------- update card: stage/interest/budget/area/converted/lost ---------------- */

function LeadEditForm({
  lead,
  users,
  onSaved,
}: {
  lead: LeadDetail;
  users: UserLite[];
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [stage, setStage] = useState<LeadStage>(lead.stage);
  const [interest, setInterest] = useState(lead.interest ?? "clear");
  const [conv, setConv] = useState(lead.converted ?? "clear");
  const [budget, setBudget] = useState(lead.budget ?? "");
  const [area, setArea] = useState(lead.preferredArea ?? "");
  const [lostReason, setLostReason] = useState(lead.lostReason ?? "");
  const [saving, setSaving] = useState(false);

  const stageIdx = LEAD_STAGES.indexOf(stage);
  const hasVisitFields = Boolean(lead.visitDate || lead.visitTime || lead.visitStatus || lead.visitHostId);
  const showVisit = stageIdx >= 3 || hasVisitFields;
  const showLost = stage === "lost" || conv === "no" || Boolean(lead.lostReason);

  async function save() {
    setSaving(true);
    try {
      const json: Record<string, unknown> = {
        stage,
        interest: interest === "clear" ? null : interest,
        budget: budget.trim() || null,
        preferredArea: area.trim() || null,
        converted: conv === "clear" ? null : conv,
      };
      if (showLost) json.lostReason = lostReason.trim() || null;
      await api(`/leads/${lead.id}`, { method: "PATCH", json });
      toast.success(t("c.saved"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Section
        title={t("l.updates")}
        right={
          <Button className="h-10" disabled={saving} onClick={() => void save()}>
            {saving ? t("c.loading") : t("c.save")}
          </Button>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">{t("l.stage")}</Label>
            <Select value={stage} onValueChange={(v) => setStage(v as LeadStage)}>
              <SelectTrigger className="mt-1 h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEAD_STAGES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`lead.stage_${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t("l.interest")}</Label>
            <Select value={interest} onValueChange={setInterest}>
              <SelectTrigger className="mt-1 h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="clear">{t("c.none")}</SelectItem>
                {INTERESTS.map((i) => (
                  <SelectItem key={i} value={i}>
                    {t(`lead.interest_${i}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t("l.budget")}</Label>
            <Input
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="mt-1 h-11"
              aria-label={t("l.budget")}
            />
          </div>
          <div>
            <Label className="text-xs">{t("l.area")}</Label>
            <Input
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="mt-1 h-11"
              aria-label={t("l.area")}
            />
          </div>
          <div className="col-span-2">
            <Label className="text-xs">{t("l.converted")}</Label>
            <Select value={conv} onValueChange={setConv}>
              <SelectTrigger className="mt-1 h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="clear">{t("c.none")}</SelectItem>
                <SelectItem value="pending">{t("c.new")}</SelectItem>
                <SelectItem value="yes">{t("lead.stage_converted")}</SelectItem>
                <SelectItem value="no">{t("l.convertedNo")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {showLost ? (
            <div className="col-span-2">
              <Label className="text-xs">{t("l.lostReason")}</Label>
              <Input
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                className="mt-1 h-11"
                aria-label={t("l.lostReason")}
              />
            </div>
          ) : null}
        </div>
      </Section>
      {showVisit ? <VisitForm lead={lead} users={users} onSaved={onSaved} /> : null}
    </>
  );
}

/* ---------------- wasted-lead card: mark (sales) + review (admin) ---------------- */

function WastedCard({
  lead,
  user,
  onSaved,
}: {
  lead: LeadDetail;
  user: PublicUser;
  onSaved: () => void;
}) {
  const { t, fmtDate } = useI18n();
  const isAdmin = user.role === "admin";
  const canMark = !lead.wasted && !FINAL_STAGES.includes(lead.stage);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<WastedReason>("no_pickup");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function mark() {
    setBusy(true);
    try {
      await api(`/leads/${lead.id}`, {
        method: "PATCH",
        json: { wasted: true, wastedReason: reason, wastedNote: note.trim() || undefined },
      });
      toast.success(t("l.wastedSet"));
      setOpen(false);
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setBusy(false);
    }
  }

  async function review(decision: "confirmed" | "restored") {
    setBusy(true);
    try {
      await api(`/leads/${lead.id}`, { method: "PATCH", json: { wastedReview: decision } });
      toast.success(decision === "confirmed" ? t("l.wastedConfirmed") : t("l.wastedRestored"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setBusy(false);
    }
  }

  /* already wasted — banner with reason + review actions */
  if (lead.wasted) {
    return (
      <Card className={lead.wastedReview === "pending" ? "border-amber-500/40 bg-amber-500/5" : "border-rose-500/30 bg-rose-500/5"}>
        <CardContent className="space-y-2 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <WastedBadge review={lead.wastedReview} />
            <span className="text-xs text-muted-foreground">
              {t("l.wastedBy")}: {lead.wastedByName ?? "—"}
              {lead.wastedAt ? ` · ${fmtDate(lead.wastedAt)}` : ""}
            </span>
          </div>
          <p className="text-sm">{lead.wastedReason ?? "—"}</p>
          {lead.wastedReview === "pending" && isAdmin ? (
            <div className="flex gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                className="h-9 flex-1 text-xs text-rose-700"
                disabled={busy}
                onClick={() => void review("confirmed")}
              >
                {t("l.confirmWasted")}
              </Button>
              <Button
                size="sm"
                className="h-9 flex-1 text-xs"
                disabled={busy}
                onClick={() => void review("restored")}
              >
                {t("l.restoreLead")}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  /* not wasted — offer the mark action */
  if (!canMark) return null;
  return (
    <Card>
      <CardContent className="space-y-2 py-3">
        <button
          type="button"
          className="flex w-full items-center justify-between text-left"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <span className="text-sm font-medium text-muted-foreground">{t("l.markWasted")}</span>
          <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
        </button>
        {open ? (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {WASTED_REASONS.map((r) => (
                <FilterPill
                  key={r}
                  active={reason === r}
                  label={t(`l.wreason_${r}`)}
                  onClick={() => setReason(r)}
                />
              ))}
            </div>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("l.wastedReasonNote")}
              className="h-10"
              aria-label={t("l.wastedReasonNote")}
            />
            <Button size="sm" className="h-10 w-full text-sm" disabled={busy} onClick={() => void mark()}>
              {busy ? t("c.loading") : t("l.markWasted")}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ---------------- owner reassignment (admin/ops) ---------------- */

function OwnerReassign({
  lead,
  users,
  onDone,
}: {
  lead: LeadDetail;
  users: UserLite[];
  onDone: () => void;
}) {
  const { t } = useI18n();
  const sales = users.filter((u) => u.role === "sales");
  const [owner, setOwner] = useState(lead.ownerId ?? "");
  const [saving, setSaving] = useState(false);

  async function assign() {
    if (!owner) return;
    setSaving(true);
    try {
      await api("/leads/assign", { method: "POST", json: { ids: [lead.id], ownerId: owner } });
      toast.success(t("l.assignSuccess"));
      onDone();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section
      title={t("l.reassign")}
      right={
        <Button className="h-10" disabled={saving || !owner} onClick={() => void assign()}>
          {saving ? t("c.loading") : t("l.assign")}
        </Button>
      }
    >
      <Select value={owner || undefined} onValueChange={setOwner}>
        <SelectTrigger className="h-11">
          <SelectValue placeholder={t("l.assignTo")} />
        </SelectTrigger>
        <SelectContent>
          {sales.map((u) => (
            <SelectItem key={u.id} value={u.id}>
              {u.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {lead.ownerName ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("l.owner")}: {lead.ownerName}
        </p>
      ) : null}
    </Section>
  );
}

/* ---------------- bulk assign sheet (ops/admin multi-select) ---------------- */

function AssignSheet({
  open,
  onOpenChange,
  ids,
  users,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  ids: string[];
  users: UserLite[];
  onDone: () => void;
}) {
  const { t } = useI18n();
  const sales = users.filter((u) => u.role === "sales");
  const [mode, setMode] = useState<"one" | "rr">("one");
  const [owner, setOwner] = useState("");
  const [rr, setRr] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const canSubmit = mode === "one" ? Boolean(owner) : rr.length > 0;

  async function assign() {
    setSaving(true);
    try {
      const json = mode === "one" ? { ids, ownerId: owner } : { ids, roundRobin: rr };
      await api("/leads/assign", { method: "POST", json });
      toast.success(t("l.assignSuccess"));
      onDone();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="pb-2">
          <SheetTitle>{t("l.assignN", { n: ids.length })}</SheetTitle>
        </SheetHeader>
        <div className="space-y-3 px-4 pb-6">
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant={mode === "one" ? "default" : "outline"}
              className="h-11"
              onClick={() => setMode("one")}
            >
              {t("l.singleOwner")}
            </Button>
            <Button
              variant={mode === "rr" ? "default" : "outline"}
              className="h-11"
              onClick={() => setMode("rr")}
            >
              {t("l.roundRobin")}
            </Button>
          </div>
          {mode === "one" ? (
            <Select value={owner || undefined} onValueChange={setOwner}>
              <SelectTrigger className="h-11">
                <SelectValue placeholder={t("l.assignTo")} />
              </SelectTrigger>
              <SelectContent>
                {sales.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="max-h-64 space-y-1 overflow-y-auto">
              {sales.map((u) => (
                <label key={u.id} className="flex min-h-[48px] items-center gap-3 rounded-lg border px-3">
                  <Checkbox
                    checked={rr.includes(u.id)}
                    onCheckedChange={(v) =>
                      setRr(v ? [...rr, u.id] : rr.filter((x) => x !== u.id))
                    }
                    aria-label={u.name}
                  />
                  <span className="text-sm">{u.name}</span>
                </label>
              ))}
            </div>
          )}
          <Button className="h-12 w-full" disabled={!canSubmit || saving} onClick={() => void assign()}>
            {saving ? t("c.loading") : t("l.assignN", { n: ids.length })}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* ---------------- the screen ---------------- */

export function LeadsScreen({ user }: ScreenProps) {
  const { t, fmtDate } = useI18n();
  const nav = useOpchaNav();
  const isMgr = user.role === "admin";
  const canLog = user.role === "sales" || user.role === "admin";

  const isMobile = useIsMobile();
  const lsKey = `opcha.leads.filters.${user.id}`;

  /* boot: explicit URL params (shareable) → the user's saved filters →
   * the default view (Today's Follow-ups, no clicks needed) */
  const [booted] = useState(() => bootFilters(user.id));
  const [f, setF] = useState<F>(booted?.f ?? DEFAULT_F);
  const [page, setPage] = useState(booted?.page ?? 1);
  const [qInput, setQInput] = useState((booted?.f ?? DEFAULT_F).q);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailBundle | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  const [users, setUsers] = useState<UserLite[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);

  /* open a deep-linked lead (from sales home / dashboards), then clear */
  const navLeadId = nav.leadId;
  useEffect(() => {
    if (!navLeadId) return;
    setDetailId(navLeadId);
    nav.clearLeadId();
  }, [navLeadId, nav.clearLeadId]);

  /* pre-applied filters from the admin dashboard (drill into one
   * salesperson's book, the wasted queue, overdue list or a stage) —
   * mapped into the compact model; overdue becomes the follow-up window.
   * The dashboard links mean the whole book with ONE filter, so the two
   * primary dimensions reset first (default window must not leak in). */
  const navFilter = nav.filter;
  useEffect(() => {
    if (!navFilter) return;
    const nf = navFilter;
    setF((cur) => ({
      ...cur,
      followup: nf.overdue ? "overdue" : "",
      assigned: "",
      fuFrom: "",
      fuTo: "",
      q: nf.q !== undefined ? nf.q : "",
      stage: nf.stage !== undefined ? nf.stage : "",
      interest: nf.interest !== undefined ? nf.interest : "",
      outcome: nf.outcome !== undefined ? nf.outcome : "",
      priority: Boolean(nf.priority),
      wasted: Boolean(nf.wasted),
      owner: nf.owner !== undefined ? nf.owner : "",
    }));
    if (nf.q !== undefined) setQInput(nf.q);
    setPage(1);
    nav.clearFilter();
  }, [navFilter, nav.clearFilter]);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await api<Summary>("/leads/summary"));
    } catch {
      /* header counts are non-critical */
    }
  }, []);

  const loadList = useCallback(
    async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (f.q) params.set("q", f.q);
        if (f.stage) params.set("stage", f.stage);
        if (f.followup) params.set("followup", f.followup);
        if (f.followup === "custom") {
          if (f.fuFrom) params.set("fuFrom", f.fuFrom);
          if (f.fuTo) params.set("fuTo", f.fuTo);
        }
        if (f.assigned) params.set("assigned", f.assigned);
        if (f.owner && isMgr) params.set("owner", f.owner);
        if (f.interest) params.set("interest", f.interest);
        if (f.outcome) params.set("outcome", f.outcome);
        if (f.priority) params.set("priority", "1");
        if (f.wasted) params.set("wasted", "1");
        params.set("page", String(page));
        setData(await api<ListResponse>(`/leads?${params.toString()}`));
      } catch {
        toast.error(t("c.error"));
      } finally {
        setLoading(false);
      }
      // keep the header counts fresh alongside the list
      void loadSummary();
    },
    [f, page, isMgr, t, loadSummary]
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  /* debounced search → the filter state */
  useEffect(() => {
    if (qInput === f.q) return;
    const h = setTimeout(() => {
      setF((cur) => ({ ...cur, q: qInput }));
      setPage(1);
    }, 350);
    return () => clearTimeout(h);
  }, [qInput, f.q]);

  /* external filter changes (cards, chips, deep-links, back button) sync
   * the search input back */
  useEffect(() => {
    setQInput(f.q);
  }, [f.q]);

  /* URL mirror + persistence: push every user-driven change so views are
   * shareable and the back button restores the previous filter state. */
  const suppressPush = useRef(true);
  useEffect(() => {
    const qs = filtersToParams(f, page).toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (suppressPush.current) {
      suppressPush.current = false;
      window.history.replaceState(null, "", next);
    } else {
      window.history.pushState(null, "", next);
    }
    try {
      window.localStorage.setItem(lsKey, filtersToParams(f).toString());
    } catch {
      /* storage unavailable */
    }
  }, [f, page, lsKey]);

  /* back/forward: re-read the URL without re-pushing it */
  useEffect(() => {
    const onPop = () => {
      const p = new URLSearchParams(window.location.search);
      suppressPush.current = true;
      setF(paramsToF(p));
      setPage(Math.max(1, Number(p.get("page")) || 1));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    api<{ users: UserLite[] }>("/leads/assign")
      .then((r) => setUsers(r.users))
      .catch(() => {});
  }, []);

  const loadDetail = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      try {
        const res = await api<DetailBundle>(`/leads/${id}`);
        setDetail(res);
      } catch (e) {
        toastApiError(e, t);
        setDetailId(null);
        setDetail(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    if (detailId) void loadDetail(detailId);
  }, [detailId, loadDetail]);

  /* boss star toggle (admin only) */
  const togglePriority = useCallback(
    async (leadId: string, cur: boolean) => {
      try {
        await api(`/leads/${leadId}`, { method: "PATCH", json: { priority: !cur } });
        toast.success(t(!cur ? "l.prioritySet" : "l.priorityClear"));
        void loadDetail(leadId);
        void loadList();
      } catch (e) {
        toastApiError(e, t);
      }
    },
    [t, loadDetail, loadList]
  );

  function backToList() {
    setDetail(null);
    setDetailId(null);
    void loadList();
  }

  function toggleSel(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  /* ---------------- daily-focus interactions ---------------- */

  /** Which quick-view tab is active, derived purely from the filter state: a
   * tab highlights only when its queue dimensions are set exactly (follow-up
   * window / assigned-today / priority, with no mix). */
  const tab: QuickView | "" =
    f.followup === "upto_today" && !f.assigned && !f.priority
      ? "followups"
      : f.assigned === "today" && !f.followup && !f.priority
        ? "new"
        : f.followup === "overdue" && !f.assigned && !f.priority
          ? "overdue"
          : f.priority && !f.followup && !f.assigned
            ? "priority"
            : "";

  /** KPI cards apply their exact view (everything else reset), which keeps
   * the card counts identical to the rows the list then shows. */
  const applyCard = useCallback((which: "assigned" | "total" | "fupToday" | "overdue") => {
    setPage(1);
    if (which === "total") setF({ ...BLANK_F });
    else if (which === "assigned") setF({ ...BLANK_F, assigned: "today" });
    else if (which === "fupToday") setF({ ...BLANK_F, followup: "today" });
    else setF({ ...BLANK_F, followup: "overdue" });
  }, []);

  /** Switching a quick view swaps only the queue dimensions (follow-up
   * window / assigned-today / priority) and keeps the toolbar context —
   * search, stage, owner, temperature, call result, wasted. */
  const switchQuickView = useCallback((which: QuickView) => {
    setPage(1);
    setF((cur) => ({
      ...cur,
      followup: which === "followups" ? "upto_today" : which === "overdue" ? "overdue" : "",
      assigned: which === "new" ? "today" : "",
      priority: which === "priority",
      fuFrom: "",
      fuTo: "",
    }));
  }, []);

  /** Clear all → remove the saved filters and land back on the default view. */
  const clearAll = useCallback(() => {
    setPage(1);
    setF({ ...DEFAULT_F });
    try {
      window.localStorage.removeItem(lsKey);
    } catch {
      /* storage unavailable */
    }
  }, [lsKey]);

  /** Selecting a follow-up window from the dropdown ("custom" prefills a
   * 7-day window so the view is never empty). */
  const setFollowup = useCallback((mode: string) => {
    setPage(1);
    setF((cur) => {
      if (mode === "custom") {
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: DHAKA_TZ }).format(new Date());
        const to = new Date(`${today}T00:00:00Z`);
        to.setUTCDate(to.getUTCDate() + 6);
        return {
          ...cur,
          followup: "custom",
          fuFrom: cur.fuFrom || today,
          fuTo: cur.fuTo || to.toISOString().slice(0, 10),
        };
      }
      return { ...cur, followup: (mode || "") as F["followup"], fuFrom: "", fuTo: "" };
    });
  }, []);

  const fuLabel = useCallback(
    (mode: string): string => {
      switch (mode) {
        case "today":
          return t("c.today");
        case "overdue":
          return t("c.overdue");
        case "tomorrow":
          return t("c.tomorrow");
        case "week":
          return t("lf.thisWeek");
        case "custom":
          return [f.fuFrom, f.fuTo].filter(Boolean).join(" → ");
        case "upto_today":
          return t("lf.tabFup");
        default:
          return "";
      }
    },
    [t, f.fuFrom, f.fuTo]
  );

  /** Active (non-default) filters shown as removable chips — only when
   * something is actually applied. Queue dimensions (follow-up window /
   * assigned-today / priority) are NOT chipped while a quick-view tab is
   * active: the highlighted tab already communicates the queue. */
  const queueCovered = tab !== "";
  const ownerName = f.owner
    ? f.owner === "none"
      ? t("l.unassigned")
      : users.find((u) => u.id === f.owner)?.name ?? f.owner
    : "";
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (f.q) {
    chips.push({
      key: "q",
      label: `“${f.q}”`,
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, q: "" }));
      },
    });
  }
  if (f.stage) {
    chips.push({
      key: "stage",
      label: `${t("l.stage")}: ${t(`lead.stage_${f.stage}`)}`,
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, stage: "" }));
      },
    });
  }
  if (f.followup && !queueCovered) {
    chips.push({
      key: "fu",
      label: `${t("l.followUp")}: ${fuLabel(f.followup)}`,
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, followup: "", fuFrom: "", fuTo: "" }));
      },
    });
  }
  if (f.assigned && !queueCovered) {
    chips.push({
      key: "assigned",
      label: t("lf.assignedToday"),
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, assigned: "" }));
      },
    });
  }
  if (f.owner && isMgr) {
    chips.push({
      key: "owner",
      label: `${t("lf.assignedTo")}: ${ownerName}`,
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, owner: "" }));
      },
    });
  }
  if (f.interest) {
    chips.push({
      key: "interest",
      label: `${t("l.interest")}: ${t(`lead.interest_${f.interest}`)}`,
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, interest: "" }));
      },
    });
  }
  if (f.outcome) {
    chips.push({
      key: "outcome",
      label: `${t("l.outcome")}: ${t(`lead.outcome_${f.outcome}`)}`,
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, outcome: "" }));
      },
    });
  }
  if (f.priority && !queueCovered) {
    chips.push({
      key: "priority",
      label: t("l.priority"),
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, priority: false }));
      },
    });
  }
  if (f.wasted) {
    chips.push({
      key: "wasted",
      label: t("l.wasted"),
      clear: () => {
        setPage(1);
        setF((c) => ({ ...c, wasted: false }));
      },
    });
  }

  /* ---------------- detail view ---------------- */
  if (detailId) {
    const lead = detail?.lead;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="h-11 w-11 shrink-0"
            onClick={backToList}
            aria-label={t("c.back")}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Button>
          {lead ? (
            <div className="min-w-0 flex-1">
              <h2 className="flex items-center gap-1 truncate text-base font-semibold leading-tight">
                {lead.priority ? (
                  <Star className="h-4 w-4 shrink-0 fill-amber-500 text-amber-500" aria-hidden />
                ) : null}
                <span className="truncate">{lead.name}</span>
              </h2>
              <p className="text-xs text-muted-foreground">{prettyPhone(lead.phone)}</p>
            </div>
          ) : (
            <div className="flex-1">
              <SkeletonRows rows={1} />
            </div>
          )}
          {lead ? (
            <>
              <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={t("l.call")}>
                <a href={`tel:${lead.id}`}>
                  <PhoneCall className="h-5 w-5 text-emerald-700" aria-hidden />
                </a>
              </Button>
              <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={t("l.whatsapp")}>
                <a
                  href={`https://wa.me/${lead.id.replace("+", "")}?text=${encodeURIComponent(t("l.waText"))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="h-5 w-5 text-emerald-700" aria-hidden />
                </a>
              </Button>
            </>
          ) : null}
          {lead ? (
            <Button
              variant="ghost"
              size="icon"
              className={`h-11 w-11 shrink-0 ${user.role === "admin" ? "" : "pointer-events-none opacity-80"}`}
              aria-label={t("l.priority")}
              disabled={user.role !== "admin"}
              onClick={() => void togglePriority(lead.id, lead.priority)}
            >
              <Star
                className={`h-5 w-5 ${lead.priority ? "fill-amber-500 text-amber-500" : "text-muted-foreground"}`}
                aria-hidden
              />
            </Button>
          ) : null}
        </div>

        {detail && lead ? (
          <>
            {/* the guided one-by-one flow: contact → interest → visit → close */}
            <LeadSteps
              lead={detail.lead}
              users={users}
              meId={user.id}
              onSaved={() => {
                void loadDetail(detail.lead.id);
                void loadList();
              }}
              onLogCall={() => setLogOpen(true)}
            />

            {/* everything else stays folded away to keep the flow simple */}
            <Fold title={t("l.details")}>
              <div className="space-y-4">
                <WastedCard
                  key={`wasted|${detail.lead.id}|${detail.lead.updatedAt}`}
                  lead={detail.lead}
                  user={user}
                  onSaved={() => void loadDetail(detail.lead.id)}
                />

                <SevenPointCard lead={detail.lead} names={new Map(Object.entries(detail.names))} />

                <p className="text-xs text-muted-foreground">
                  {t("l.source")}: {detail.lead.source} · {t("l.uploadedBy")}:{" "}
                  {detail.lead.uploadedByName ?? "—"} · {t("l.created")}: {fmtDate(detail.lead.createdAt)}
                </p>

                <LeadEditForm
                  key={`${detail.lead.id}|${detail.lead.updatedAt}`}
                  lead={detail.lead}
                  users={users}
                  onSaved={() => void loadDetail(detail.lead.id)}
                />

                {isMgr ? (
                  <OwnerReassign
                    lead={detail.lead}
                    users={users}
                    onDone={() => void loadDetail(detail.lead.id)}
                  />
                ) : null}
              </div>
            </Fold>

            <Fold title={t("j.journey")}>
              <p className="pb-2 text-[11px] text-muted-foreground">{t("j.journeyHint")}</p>
              <JourneyTimeline
                calls={detail.calls}
                history={detail.history}
                names={detail.names}
                createdAt={detail.lead.createdAt}
                createdByName={detail.lead.uploadedByName ?? null}
              />
            </Fold>

            {canLog ? (
              <LogCallSheet
                lead={detail.lead}
                open={logOpen}
                onOpenChange={setLogOpen}
                onLogged={() => {
                  void loadDetail(detail.lead.id);
                  void loadList();
                }}
              />
            ) : null}
          </>
        ) : detailLoading ? (
          <SkeletonRows rows={4} />
        ) : null}
      </div>
    );
  }

  /* ---------------- list view ---------------- */

  /* the shared compact toolbar controls (desktop row + mobile sheet) */
  const searchBox = (
    <div className="relative min-w-0 flex-1">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        value={qInput}
        onChange={(e) => setQInput(e.target.value)}
        placeholder={t("l.searchPh")}
        className="h-11 pl-9"
        aria-label={t("c.search")}
      />
    </div>
  );

  const selectBtn = isMgr ? (
    <Button
      variant={selectMode ? "default" : "outline"}
      className="h-11 shrink-0 px-3"
      onClick={() => {
        setSelectMode(!selectMode);
        setSelected([]);
      }}
      aria-pressed={selectMode}
    >
      {selectMode ? (
        <SquareCheckBig className="h-4 w-4" aria-hidden />
      ) : (
        <Square className="h-4 w-4" aria-hidden />
      )}
      <span className="hidden sm:inline">{t("l.selectMode")}</span>
    </Button>
  ) : null;

  const stageSelect = (
    <Select
      value={f.stage || "__all"}
      onValueChange={(v) => {
        setPage(1);
        setF((c) => ({ ...c, stage: v === "__all" ? "" : v }));
      }}
    >
      <SelectTrigger className="h-10 w-full text-[13px]" aria-label={t("l.stage")}>
        <SelectValue placeholder={t("l.stage")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{`${t("l.stage")} · ${t("c.all")}`}</SelectItem>
        {LEAD_STAGES.map((s) => (
          <SelectItem key={s} value={s}>
            {t(`lead.stage_${s}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const followupSelect = (
    <Select
      value={f.followup === "" || f.followup === "upto_today" ? "__all" : f.followup}
      onValueChange={(v) => setFollowup(v === "__all" ? "" : v)}
    >
      <SelectTrigger className="h-10 w-full text-[13px]" aria-label={t("l.followUp")}>
        <SelectValue placeholder={t("l.followUp")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{`${t("l.followUp")} · ${t("c.all")}`}</SelectItem>
        <SelectItem value="today">{t("c.today")}</SelectItem>
        <SelectItem value="overdue">{t("c.overdue")}</SelectItem>
        <SelectItem value="tomorrow">{t("c.tomorrow")}</SelectItem>
        <SelectItem value="week">{t("lf.thisWeek")}</SelectItem>
        <SelectItem value="custom">{t("lc.custom")}</SelectItem>
      </SelectContent>
    </Select>
  );

  const ownerSelect = isMgr ? (
    <Select
      value={f.owner || "__all"}
      onValueChange={(v) => {
        setPage(1);
        setF((c) => ({ ...c, owner: v === "__all" ? "" : v }));
      }}
    >
      <SelectTrigger className="h-10 w-full text-[13px]" aria-label={t("lf.assignedTo")}>
        <SelectValue placeholder={t("lf.assignedTo")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{`${t("lf.assignedTo")} · ${t("c.all")}`}</SelectItem>
        {users
          .filter((u) => u.role === "sales")
          .map((u) => (
            <SelectItem key={u.id} value={u.id}>
              {u.name}
            </SelectItem>
          ))}
        <SelectItem value="none">{t("l.unassigned")}</SelectItem>
      </SelectContent>
    </Select>
  ) : null;

  const customDates = f.followup === "custom" ? (
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <Label className="text-xs">{t("lf.from")}</Label>
        <Input
          type="date"
          value={f.fuFrom}
          onChange={(e) => {
            setPage(1);
            setF((c) => ({ ...c, fuFrom: e.target.value }));
          }}
          className="mt-1 h-10"
          aria-label={t("lf.from")}
        />
      </div>
      <div className="flex-1">
        <Label className="text-xs">{t("lf.to")}</Label>
        <Input
          type="date"
          value={f.fuTo}
          onChange={(e) => {
            setPage(1);
            setF((c) => ({ ...c, fuTo: e.target.value }));
          }}
          className="mt-1 h-10"
          aria-label={t("lf.to")}
        />
      </div>
    </div>
  ) : null;

  /* temperature (hot / warm / cold / not interested) — an attribute, so it
   * lives behind the Filters button, not in the tab row */
  const temperatureSelect = (
    <Select
      value={f.interest || "__all"}
      onValueChange={(v) => {
        setPage(1);
        setF((c) => ({ ...c, interest: v === "__all" ? "" : v }));
      }}
    >
      <SelectTrigger className="h-10 w-full text-[13px]" aria-label={t("lf.temperature")}>
        <SelectValue placeholder={t("lf.temperature")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{`${t("lf.temperature")} · ${t("c.all")}`}</SelectItem>
        {INTERESTS.map((i) => (
          <SelectItem key={i} value={i}>
            {t(`lead.interest_${i}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  /* last call result — an attribute behind the Filters button */
  const callResultSelect = (
    <Select
      value={f.outcome || "__all"}
      onValueChange={(v) => {
        setPage(1);
        setF((c) => ({ ...c, outcome: v === "__all" ? "" : v }));
      }}
    >
      <SelectTrigger className="h-10 w-full text-[13px]" aria-label={t("lf.callResult")}>
        <SelectValue placeholder={t("lf.callResult")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{`${t("lf.callResult")} · ${t("c.all")}`}</SelectItem>
        {CALL_OUTCOMES.map((o) => (
          <SelectItem key={o} value={o}>
            {t(`lead.outcome_${o}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  /* the body shared by the desktop Filters popover and the mobile sheet:
   * follow-up window (+ custom dates), owner (admin), temperature, call
   * result and the wasted queue toggle. */
  const filtersBody = (
    <>
      <div>
        <Label className="text-xs">{t("l.followUp")}</Label>
        <div className="mt-1">{followupSelect}</div>
      </div>
      {customDates}
      {ownerSelect ? (
        <div>
          <Label className="text-xs">{t("lf.assignedTo")}</Label>
          <div className="mt-1">{ownerSelect}</div>
        </div>
      ) : null}
      <div>
        <Label className="text-xs">{t("lf.temperature")}</Label>
        <div className="mt-1">{temperatureSelect}</div>
      </div>
      <div>
        <Label className="text-xs">{t("lf.callResult")}</Label>
        <div className="mt-1">{callResultSelect}</div>
      </div>
      <div className="flex flex-wrap gap-1.5 pt-1">
        <FilterPill
          active={f.wasted}
          label={t("l.wasted")}
          onClick={() => {
            setPage(1);
            setF((c) => ({ ...c, wasted: !c.wasted }));
          }}
        />
      </div>
    </>
  );

  /* the single Filters button — desktop opens the popover, mobile the sheet */
  const filtersBadge =
    chips.length > 0 ? (
      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1 text-[11px] font-bold text-white tabular-nums">
        {chips.length}
      </span>
    ) : null;

  const filtersBtn = (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-10 shrink-0 gap-1.5 px-3 text-[13px]">
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
          {t("lf.filters")}
          {filtersBadge}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3 p-3">
        {filtersBody}
      </PopoverContent>
    </Popover>
  );

  /* the quick-view tabs — work queues (today's follow-ups / new today /
   * overdue / priority), never attributes; they scroll on narrow screens */
  const quickTabs = (
    <div
      className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-muted p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="tablist"
      aria-label={t("lf.filters")}
    >
      {QUICK_VIEW_DEFS.map((v) => {
        const Icon = v.icon;
        const active = tab === v.id;
        return (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => switchQuickView(v.id)}
            className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors ${
              active
                ? "bg-background text-emerald-700 shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {t(v.labelKey)}
          </button>
        );
      })}
    </div>
  );

  const chipsRow = chips.length > 0 ? (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.clear}
          aria-label={`${chip.label} ✕`}
          className="inline-flex h-7 max-w-full items-center gap-1 rounded-full border bg-muted/60 pl-2.5 pr-1.5 text-xs transition-colors hover:border-emerald-600/40"
        >
          <span className="truncate">{chip.label}</span>
          <X className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs font-semibold text-emerald-700"
        onClick={() => clearAll()}
      >
        {t("lf.clearAll")}
      </Button>
    </div>
  ) : null;

  return (
    <div className="space-y-3">
      {/* daily focus header — four clickable KPI cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <KpiCard
          label={t("lf.assignedToday")}
          value={summary?.todayAssigned ?? null}
          icon={CalendarCheck}
          active={f.assigned === "today" && !f.followup && !f.priority}
          onClick={() => applyCard("assigned")}
        />
        <KpiCard
          label={t("lf.total")}
          value={summary?.total ?? null}
          icon={Users}
          active={isBlankF(f)}
          onClick={() => applyCard("total")}
        />
        <KpiCard
          label={t("lf.fupToday")}
          value={summary?.followupsToday ?? null}
          icon={PhoneCall}
          active={f.followup === "today" && !f.assigned && !f.priority}
          onClick={() => applyCard("fupToday")}
        />
        <KpiCard
          label={t("c.overdue")}
          value={summary?.overdue ?? null}
          icon={AlertTriangle}
          danger
          active={f.followup === "overdue" && !f.assigned && !f.priority}
          onClick={() => applyCard("overdue")}
        />
      </div>

      {/* search — its own row above the single toolbar row */}
      <div className="flex items-center gap-2">
        {searchBox}
        {selectBtn}
        {isMobile ? (
          <Button
            variant="outline"
            className="h-11 shrink-0 gap-1.5 px-3"
            onClick={() => setSheetOpen(true)}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{t("lf.filters")}</span>
            {filtersBadge}
          </Button>
        ) : null}
      </div>

      {/* THE one row: quick-view tabs + Stage dropdown + a single Filters
       * button. Overdue and Priority are tabs (work queues); temperature,
       * call result and wasted wait behind the Filters button. Mobile keeps
       * the tabs in the row and moves Stage into the sheet. */}
      {isMobile ? (
        quickTabs
      ) : (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {quickTabs}
          <div className="w-[132px] shrink-0">{stageSelect}</div>
          {filtersBtn}
        </div>
      )}

      {/* active filters as removable chips — only when something is applied */}
      {chipsRow}

      {selectMode && selected.length > 0 ? (
        <Button className="h-11 w-full" onClick={() => setAssignOpen(true)}>
          {t("l.assignN", { n: selected.length })}
        </Button>
      ) : null}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={tab === "followups" ? t("sh.allCaught") : t("l.empty")}
          hint={tab === "followups" ? t("lf.nothingDue") : t("l.emptyHint")}
        />
      ) : (
        <Card>
          <CardContent className="divide-y p-0">
            {data.items.map((l) => (
              <FocusRow
                key={l.id}
                lead={l}
                showOwner={isMgr}
                selectMode={selectMode}
                selected={selected.includes(l.id)}
                onToggle={() => toggleSel(l.id)}
                onOpen={() => setDetailId(l.id)}
              />
            ))}
          </CardContent>
        </Card>
      )}

      {data ? (
        <PageBar page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
      ) : null}

      <AssignSheet
        open={assignOpen}
        onOpenChange={setAssignOpen}
        ids={selected}
        users={users}
        onDone={() => {
          setSelected([]);
          setSelectMode(false);
          setAssignOpen(false);
          void loadList();
        }}
      />

      {/* mobile: everything behind the Filters button lands in this sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)]">
          <SheetHeader className="pb-2">
            <SheetTitle>{t("lf.filters")}</SheetTitle>
          </SheetHeader>
          <div className="space-y-3 px-4 pb-6">
            {/* Stage lives in the sheet on mobile (no room next to the tabs) */}
            <div>
              <Label className="text-xs">{t("l.stage")}</Label>
              <div className="mt-1">{stageSelect}</div>
            </div>
            {filtersBody}
            {chipsRow}
            <Button className="h-11 w-full" onClick={() => setSheetOpen(false)}>
              {t("c.done")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
