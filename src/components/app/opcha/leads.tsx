"use client";
// OP CHA module 2-b — the Leads workhorse screen (spec §6) for sales/ops/admin:
// searchable, filterable, paginated lead list (with ops/admin multi-select +
// bulk/round-robin assignment) and an internal detail view with the 7-point
// card, call timeline, guarded stage/visit/conversion updates and owner
// reassignment. Deep-links from other screens via useOpchaNav().leadId.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  CalendarClock,
  ChevronRight,
  MessageCircle,
  Phone,
  PhoneCall,
  Search,
  Square,
  SquareCheckBig,
  Star,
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
} from "@/lib/opcha/types";
import type { Call, LeadStage, Paged, VisitStatus } from "@/lib/opcha/types";
import {
  EmptyState,
  InterestBadge,
  OutcomeBadge,
  PageBar,
  Section,
  SkeletonRows,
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

interface DetailBundle {
  lead: LeadDetail;
  calls: (Call & { byName: string })[];
  names: Record<string, { name: string; role: string }>;
}

/* ---------------- small hoisted pieces ---------------- */

function Chip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors ${
        active
          ? "border-emerald-600 bg-emerald-600/10 text-emerald-700"
          : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
      }`}
    >
      {label}
    </button>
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

function CallTimeline({ calls }: { calls: (Call & { byName: string })[] }) {
  const { t, fmtDateTime } = useI18n();
  return (
    <ol className="space-y-3">
      {calls.map((c) => (
        <li key={c.id} className="rounded-xl border p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium">{c.byName}</span>
            <OutcomeBadge outcome={c.outcome} />
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{fmtDateTime(c.at)}</p>
          {c.interest ? (
            <div className="mt-1">
              <InterestBadge interest={c.interest} />
            </div>
          ) : null}
          {c.note ? <p className="mt-1.5 text-sm">{c.note}</p> : null}
          {c.nextFollowUpAt ? (
            <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden />
              {t("l.followUp")}: {fmtDateTime(c.nextFollowUpAt)}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/* ---------------- visit scheduling block (PATCH visit fields) ---------------- */

function VisitForm({ lead, users, onSaved }: { lead: LeadDetail; users: UserLite[]; onSaved: () => void }) {
  const { t } = useI18n();
  const hostUsers = users.filter((u) => u.role === "sales" || u.role === "admin" || u.role === "ops");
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
  const isMgr = user.role === "admin" || user.role === "ops";
  const canLog = user.role === "sales" || user.role === "admin" || user.role === "ops";

  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [stageF, setStageF] = useState("");
  const [interestF, setInterestF] = useState("");
  const [outcomeF, setOutcomeF] = useState("");
  const [overdueF, setOverdueF] = useState(false);
  const [priorityF, setPriorityF] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<LeadDetail> | null>(null);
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
      params.set("page", String(page));
      setData(await api<Paged<LeadDetail>>(`/leads?${params.toString()}`));
    } catch {
      toast.error(t("c.error"));
    } finally {
      setLoading(false);
    }
  }, [qDeb, stageF, interestF, outcomeF, overdueF, priorityF, page, t]);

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

            <Section title={t("l.history")}>
              {detail.calls.length === 0 ? (
                <EmptyState title={t("l.noCalls")} />
              ) : (
                <CallTimeline calls={detail.calls} />
              )}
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

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Chip
          active={stageF === ""}
          label={t("c.all")}
          onClick={() => {
            setStageF("");
            setPage(1);
          }}
        />
        {LEAD_STAGES.map((s) => (
          <Chip
            key={s}
            active={stageF === s}
            label={t(`lead.stage_${s}`)}
            onClick={() => {
              setStageF(stageF === s ? "" : s);
              setPage(1);
            }}
          />
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Chip
          active={interestF === ""}
          label={t("c.all")}
          onClick={() => {
            setInterestF("");
            setPage(1);
          }}
        />
        {INTERESTS.map((i) => (
          <Chip
            key={i}
            active={interestF === i}
            label={t(`lead.interest_${i}`)}
            onClick={() => {
              setInterestF(interestF === i ? "" : i);
              setPage(1);
            }}
          />
        ))}
        <Chip
          active={overdueF}
          label={t("c.overdue")}
          onClick={() => {
            setOverdueF(!overdueF);
            setPage(1);
          }}
        />
        <Chip
          active={priorityF}
          label={t("l.priority")}
          onClick={() => {
            setPriorityF(!priorityF);
            setPage(1);
          }}
        />
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Chip
          active={outcomeF === ""}
          label={t("c.all")}
          onClick={() => {
            setOutcomeF("");
            setPage(1);
          }}
        />
        {CALL_OUTCOMES.map((o) => (
          <Chip
            key={o}
            active={outcomeF === o}
            label={t(`lead.outcome_${o}`)}
            onClick={() => {
              setOutcomeF(outcomeF === o ? "" : o);
              setPage(1);
            }}
          />
        ))}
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
