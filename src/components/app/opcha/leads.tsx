"use client";
// OP CHA — the Leads workhorse screen. Pill-style filters (stage /
// temperature / call outcome, like the team's tracker) plus search; admins
// can multi-select + bulk-assign and drill into one salesperson's book. The
// detail view carries the stage stepper, the 7-point card, call timeline,
// guarded updates, the wasted-lead mark/review card and owner reassignment.
// Deep-links from other screens via useOpchaNav().leadId / .filter.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronRight,
  Inbox,
  MessageCircle,
  Phone,
  PhoneCall,
  PlusCircle,
  Search,
  Square,
  SquareCheckBig,
  Star,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/opcha/client";
import { prettyPhone } from "@/lib/opcha/phone";
import { useI18n } from "@/lib/opcha/i18n";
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

/** List response = paged leads + whole-book stage counts + wasted pending. */
type ListResponse = Paged<LeadDetail> & {
  stageCounts: Record<string, number>;
  wastedPending: number;
};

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

/** Round teal "All" button that starts each filter row. */
function AllPill({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={t("c.all")}
      className={`flex h-9 w-9 shrink-0 items-center justify-center self-start rounded-full text-[11px] font-bold transition-all active:scale-95 ${
        active
          ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/30"
          : "border bg-background text-muted-foreground hover:border-emerald-600/40 hover:text-emerald-700"
      }`}
    >
      {t("c.all")}
    </button>
  );
}

function FilterRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </div>
  );
}

function LeadListItem({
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
    new Date(lead.nextFollowUpAt as string).getTime() < Date.now() &&
    !FINAL_STAGES.includes(lead.stage);

  const content = (
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1 truncate text-sm font-medium">
        {lead.priority ? (
          <Star className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" aria-hidden />
        ) : null}
        <span className="truncate">{lead.name}</span>
      </p>
      <p className="text-xs text-muted-foreground">{prettyPhone(lead.phone)}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <StageBadge stage={lead.stage} />
        {lead.interest ? <InterestBadge interest={lead.interest} /> : null}
        {lead.wasted ? <WastedBadge review={lead.wastedReview} /> : null}
        <span
          className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs text-muted-foreground"
          title={t("l.attemptsN", { n: lead.attempts })}
        >
          <Phone className="h-3 w-3" aria-hidden />
          {lead.attempts}
        </span>
        {lead.nextFollowUpAt ? (
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs ${
              overdue ? "border-rose-500/30 bg-rose-500/10 text-rose-700" : "border-border text-muted-foreground"
            }`}
          >
            {fmtDateTime(lead.nextFollowUpAt)}
          </span>
        ) : null}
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
          {content}
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="flex min-h-[64px] w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 active:bg-muted"
      onClick={() => onOpen()}
    >
      {content}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

/* ---------------- stage stepper: the 1st-to-end flow ---------------- */

const STEPPER_DOT: Record<LeadStage, string> = {
  new: "border-slate-400 text-slate-500",
  contacted: "border-teal-500 text-teal-600",
  interested: "border-amber-500 text-amber-600",
  visit_scheduled: "border-cyan-500 text-cyan-600",
  visited: "border-green-600 text-green-700",
  negotiation: "border-orange-500 text-orange-600",
  converted: "border-emerald-600 text-emerald-700",
  lost: "border-rose-500 text-rose-600",
};

function StageStepper({ stage }: { stage: LeadStage }) {
  const { t } = useI18n();
  const stages = LEAD_STAGES as readonly LeadStage[];
  const currentIdx = stages.indexOf(stage);
  return (
    <Card>
      <CardContent className="py-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {t("j.flow")}
        </p>
        <div className="mt-2 overflow-x-auto [scrollbar-width:none]">
          <ol className="flex min-w-max items-center">
            {stages.map((s, i) => {
              const done = i < currentIdx;
              const active = i === currentIdx;
              return (
                <li key={s} className="flex items-center">
                  <div className="flex w-[74px] flex-col items-center gap-1 text-center">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full border-2 bg-background text-[10px] font-bold transition-colors ${
                        active ? STEPPER_DOT[s] : done ? "border-emerald-600 bg-emerald-600 text-white" : "border-border text-muted-foreground/60"
                      }`}
                    >
                      {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
                    </span>
                    <span
                      className={`max-w-full truncate text-[10px] leading-4 ${
                        active ? "font-bold text-foreground" : done ? "text-muted-foreground" : "text-muted-foreground/60"
                      }`}
                    >
                      {t(`lead.stage_${s}`)}
                    </span>
                  </div>
                  {i < stages.length - 1 ? (
                    <span
                      className={`h-0.5 w-4 rounded ${i < currentIdx ? "bg-emerald-500" : "bg-border"}`}
                      aria-hidden
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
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
  names: Record<string, { name: string; role: string }>
): string {
  if (v === null || v === "") return "—";
  switch (field) {
    case "stage":
      return t0(`lead.stage_${v}`);
    case "interest":
      return t0(`lead.interest_${v}`);
    case "visitStatus":
      return t0(`lead.visit_${v}`);
    case "converted":
      return v === "yes" ? t0("c.yes") : v === "no" ? t0("c.no") : v;
    case "ownerId":
    case "visitHostId":
      return names[v]?.name ?? "—";
    case "nextFollowUpAt":
      return v.slice(0, 16).replace("T", " ");
    default:
      return v;
  }
}

// placeholder-free t() for fmtDiffValue — assigned at render time (see useI18n note below)
let t0: (k: string) => string = (k) => k;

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
  t0 = t; // share the active translator with fmtDiffValue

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
          {fmtDiffValue("ownerId", ownerDiff.from, names)}
          <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          <b>{fmtDiffValue("ownerId", ownerDiff.to, names)}</b>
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
            {fmtDiffValue("stage", stageDiff.from, names)}
            <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            <b>{fmtDiffValue("stage", stageDiff.to, names)}</b>
            <span className="ml-1 text-xs text-muted-foreground">· {h.byName}</span>
          </p>
          {rest.map((d) => (
            <p key={d.field} className="text-xs text-muted-foreground">
              {t(DIFF_LABEL[d.field] ?? "c.edit")}: {fmtDiffValue(d.field, d.from, names)} →{" "}
              {fmtDiffValue(d.field, d.to, names)}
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
              {fmtDiffValue(d.field, d.from, names)}
              <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              {fmtDiffValue(d.field, d.to, names)}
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

  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [stageF, setStageF] = useState("");
  const [interestF, setInterestF] = useState("");
  const [outcomeF, setOutcomeF] = useState("");
  const [overdueF, setOverdueF] = useState(false);
  const [priorityF, setPriorityF] = useState(false);
  const [wastedF, setWastedF] = useState(false);
  const [ownerF, setOwnerF] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);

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
   * salesperson's book, the wasted queue, overdue list or a stage) */
  const navFilter = nav.filter;
  useEffect(() => {
    if (!navFilter) return;
    if (navFilter.stage !== undefined) setStageF(navFilter.stage);
    if (navFilter.interest !== undefined) setInterestF(navFilter.interest);
    if (navFilter.outcome !== undefined) setOutcomeF(navFilter.outcome);
    setOverdueF(Boolean(navFilter.overdue));
    setPriorityF(Boolean(navFilter.priority));
    setWastedF(Boolean(navFilter.wasted));
    if (navFilter.owner !== undefined) setOwnerF(navFilter.owner);
    if (navFilter.q !== undefined) {
      setQ(navFilter.q);
      setQDeb(navFilter.q);
    }
    setPage(1);
    nav.clearFilter();
  }, [navFilter, nav.clearFilter]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (qDeb) params.set("q", qDeb);
      if (stageF) params.set("stage", stageF);
      if (interestF) params.set("interest", interestF);
      if (outcomeF) params.set("outcome", outcomeF);
      if (overdueF) params.set("overdue", "1");
      if (priorityF) params.set("priority", "1");
      if (wastedF) params.set("wasted", "1");
      if (ownerF && isMgr) params.set("owner", ownerF);
      params.set("page", String(page));
      setData(await api<ListResponse>(`/leads?${params.toString()}`));
    } catch {
      toast.error(t("c.error"));
    } finally {
      setLoading(false);
    }
  }, [qDeb, stageF, interestF, outcomeF, overdueF, priorityF, wastedF, ownerF, isMgr, page, t]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    const h = setTimeout(() => {
      setQDeb(q);
      setPage(1);
    }, 350);
    return () => clearTimeout(h);
  }, [q]);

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
            <div className="flex gap-2">
              {canLog ? (
                <Button className="h-11 flex-1" onClick={() => setLogOpen(true)}>
                  <Phone className="h-4 w-4" aria-hidden />
                  {t("l.logCall")}
                </Button>
              ) : null}
              <Button asChild variant="outline" className="h-11 flex-1">
                <a href={`tel:${lead.id}`}>
                  <PhoneCall className="h-4 w-4" aria-hidden />
                  {t("l.call")}
                </a>
              </Button>
              <Button asChild variant="outline" className="h-11 flex-1">
                <a
                  href={`https://wa.me/${lead.id.replace("+", "")}?text=${encodeURIComponent(t("l.waText"))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden />
                  {t("l.whatsapp")}
                </a>
              </Button>
            </div>

            <StageStepper stage={detail.lead.stage} />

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

            <Section title={t("j.journey")}>
              <p className="pb-2 text-[11px] text-muted-foreground">{t("j.journeyHint")}</p>
              <JourneyTimeline
                calls={detail.calls}
                history={detail.history}
                names={detail.names}
                createdAt={detail.lead.createdAt}
                createdByName={detail.lead.uploadedByName ?? null}
              />
            </Section>

            {isMgr ? (
              <OwnerReassign
                lead={detail.lead}
                users={users}
                onDone={() => void loadDetail(detail.lead.id)}
              />
            ) : null}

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
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("l.searchPh")}
            className="h-11 pl-9"
            aria-label={t("c.search")}
          />
        </div>
        {isMgr ? (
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
        ) : null}
      </div>

      {/* filter panel — stage / temperature / call-outcome pill rows */}
      <div className="space-y-2 rounded-2xl border bg-muted/50 p-3">
        {isMgr ? (
          <Select
            value={ownerF || undefined}
            onValueChange={(v) => {
              setOwnerF(v === "__all" ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-full max-w-[240px] text-[13px]">
              <SelectValue placeholder={t("c.owner")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all">{t("c.all")}</SelectItem>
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
        ) : null}

        {/* row 1 — pipeline stages */}
        <FilterRow>
          <AllPill
            active={stageF === ""}
            onClick={() => {
              setStageF("");
              setPage(1);
            }}
          />
          {LEAD_STAGES.map((st) => (
            <FilterPill
              key={st}
              active={stageF === st}
              label={t(`lead.stage_${st}`)}
              count={data?.stageCounts?.[st] ?? 0}
              onClick={() => {
                setStageF(stageF === st ? "" : st);
                setPage(1);
              }}
            />
          ))}
        </FilterRow>

        {/* row 2 — temperature + attention flags */}
        <FilterRow>
          <AllPill
            active={interestF === "" && !overdueF && !priorityF && !wastedF}
            onClick={() => {
              setInterestF("");
              setOverdueF(false);
              setPriorityF(false);
              setWastedF(false);
              setPage(1);
            }}
          />
          {INTERESTS.map((i) => (
            <FilterPill
              key={i}
              active={interestF === i}
              label={t(`lead.interest_${i}`)}
              onClick={() => {
                setInterestF(interestF === i ? "" : i);
                setPage(1);
              }}
            />
          ))}
          <FilterPill
            active={overdueF}
            label={t("c.overdue")}
            onClick={() => {
              setOverdueF(!overdueF);
              setPage(1);
            }}
          />
          <FilterPill
            active={priorityF}
            label={t("l.priority")}
            onClick={() => {
              setPriorityF(!priorityF);
              setPage(1);
            }}
          />
          <FilterPill
            active={wastedF}
            label={t("l.wasted")}
            count={data?.wastedPending ?? 0}
            onClick={() => {
              setWastedF(!wastedF);
              setPage(1);
            }}
          />
        </FilterRow>

        {/* row 3 — last call outcome */}
        <FilterRow>
          <AllPill
            active={outcomeF === ""}
            onClick={() => {
              setOutcomeF("");
              setPage(1);
            }}
          />
          {CALL_OUTCOMES.map((o) => (
            <FilterPill
              key={o}
              active={outcomeF === o}
              label={t(`lead.outcome_${o}`)}
              onClick={() => {
                setOutcomeF(outcomeF === o ? "" : o);
                setPage(1);
              }}
            />
          ))}
        </FilterRow>
      </div>

      {selectMode && selected.length > 0 ? (
        <Button className="h-11 w-full" onClick={() => setAssignOpen(true)}>
          {t("l.assignN", { n: selected.length })}
        </Button>
      ) : null}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title={t("l.empty")} hint={t("l.emptyHint")} />
      ) : (
        <Card>
          <CardContent className="divide-y p-0">
            {data.items.map((l) => (
              <LeadListItem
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
    </div>
  );
}
