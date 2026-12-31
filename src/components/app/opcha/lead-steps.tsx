"use client";
// OP CHA — the guided one-by-one lead flow: 4 steps (Contact → Interest →
// Visit → Close). The active step is derived from the lead itself, the card
// shows ONE clear action and completing it advances the lead automatically —
// a salesperson can work a lead start-to-finish tapping one button at a time
// without ever touching a form. Full forms stay folded under "Details".
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CalendarCheck,
  CalendarClock,
  Check,
  Flag,
  Flame,
  MessageCircle,
  Phone,
  PhoneCall,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/opcha/client";
import { prettyPhone } from "@/lib/opcha/phone";
import { useI18n } from "@/lib/opcha/i18n";
import { INTERESTS, WASTED_REASONS } from "@/lib/opcha/types";
import type { Interest, WastedReason } from "@/lib/opcha/types";
import { InterestBadge, StageBadge } from "./ui-bits";
import { toastApiError, type LeadDetail } from "./seven-point";

export interface StepUserLite {
  id: string;
  name: string;
  role: string;
}

/** 1 contact · 2 interest · 3 visit · 4 close · 0 closed (won/lost/wasted) */
export function stepOf(lead: LeadDetail): 0 | 1 | 2 | 3 | 4 {
  if (lead.wasted && lead.wastedReview !== "restored") return 0;
  if (lead.stage === "converted" || lead.stage === "lost") return 0;
  if (!lead.contacted) return 1;
  if (lead.interest === null || lead.interest === undefined) return 2;
  if (lead.interest === "none") return 4; // not interested → close it out
  if (!lead.visitDate && lead.stage !== "visit_scheduled") return 3;
  if (lead.visitStatus === null || lead.visitStatus === "planned" || lead.visitStatus === "rescheduled")
    return 3;
  return 4;
}

const OUTCOME_TONE: Record<string, string> = {
  answered: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700",
  callback: "border-teal-500/40 bg-teal-500/15 text-teal-700",
  no_answer: "border-slate-500/40 bg-slate-500/15 text-slate-700",
  busy: "border-amber-500/40 bg-amber-500/15 text-amber-800",
  off: "border-slate-500/40 bg-slate-500/15 text-slate-700",
  wrong: "border-rose-500/40 bg-rose-500/15 text-rose-700",
};

const INTEREST_TONE: Record<string, string> = {
  hot: "border-orange-500/40 bg-orange-500/15 text-orange-700",
  warm: "border-amber-500/40 bg-amber-500/15 text-amber-800",
  cold: "border-sky-500/40 bg-sky-500/15 text-sky-700",
  none: "border-slate-500/40 bg-slate-500/15 text-slate-600",
};

/* ---------------- shared bits ---------------- */

function StepTitle({ n, title, hint }: { n: string; title: string; hint?: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">{n}</p>
      <h3 className="text-base font-semibold leading-tight">{title}</h3>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Chip({
  active,
  label,
  tone,
  onClick,
}: {
  active: boolean;
  label: string;
  tone?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
        active ? (tone ?? OUTCOME_TONE.answered) : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
      }`}
    >
      {label}
    </button>
  );
}

/* ---------------- step header: 4 dots ---------------- */

const STEP_ICONS = [Phone, Flame, CalendarCheck, Flag];

function StepDots({ current, t }: { current: number; t: (k: string) => string }) {
  const labels = [t("gs.s1"), t("gs.s2"), t("gs.s3"), t("gs.s4")];
  return (
    <div className="flex items-center justify-between gap-1" role="list" aria-label={t("gs.progress")}>
      {labels.map((label, i) => {
        const n = i + 1;
        const done = current > n || current === 0;
        const active = current === n;
        const Icon = STEP_ICONS[i];
        return (
          <div key={n} className="flex min-w-0 flex-1 flex-col items-center gap-1" role="listitem">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors ${
                done
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : active
                    ? "border-emerald-600 bg-emerald-600/10 text-emerald-700"
                    : "border-border text-muted-foreground/50"
              }`}
            >
              {done ? <Check className="h-4 w-4" aria-hidden /> : <Icon className="h-4 w-4" aria-hidden />}
            </span>
            <span
              className={`max-w-full truncate text-[10px] leading-4 ${
                active ? "font-bold text-foreground" : "text-muted-foreground/70"
              }`}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- step 1 · contact ---------------- */

function StepContact({
  lead,
  t,
  fmtDateTime,
  onSaved,
}: {
  lead: LeadDetail;
  t: (k: string, vars?: Record<string, string | number>) => string;
  fmtDateTime: (iso: string) => string;
  onSaved: () => void;
}) {
  const [outcome, setOutcome] = useState<string>("");
  const [followUp, setFollowUp] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const isFollowUp = lead.contacted;
  const waiting =
    lead.nextFollowUpAt !== null && new Date(lead.nextFollowUpAt).getTime() > Date.now();

  const needFup = outcome !== "" && outcome !== "wrong";
  const canSave = outcome !== "" && (!needFup || followUp !== "");

  function pickOutcome(o: string) {
    setOutcome(o);
    // default a +1 day follow-up so the save button is ready right away
    if (o !== "wrong" && !followUp) {
      const d = new Date(Date.now() + 86400000);
      setFollowUp(d.toISOString());
    }
  }

  function quick(days: number) {
    const d = new Date(Date.now() + days * 86400000);
    setFollowUp(d.toISOString());
  }

  async function save() {
    if (!outcome) return;
    setSaving(true);
    try {
      await api("/calls", {
        method: "POST",
        json: {
          leadId: lead.id,
          outcome,
          note: note.trim() || undefined,
          nextFollowUpAt: followUp || undefined,
        },
      });
      toast.success(t("gs.saved"));
      setOutcome("");
      setNote("");
      setFollowUp("");
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  async function markWrong() {
    setSaving(true);
    try {
      await api(`/leads/${lead.id}`, {
        method: "PATCH",
        json: { wasted: true, wastedReason: "wrong_number" },
      });
      toast.success(t("gs.wrongDone"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-emerald-500/30">
      <CardContent className="space-y-3 py-4">
        <StepTitle
          n={isFollowUp ? t("gs.followUpN") : t("gs.stepN", { n: 1 })}
          title={isFollowUp ? t("gs.s1Again") : t("gs.s1")}
          hint={isFollowUp ? t("gs.s1AgainHint") : t("gs.s1Hint")}
        />

        {isFollowUp && lead.lastCallOutcome ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Phone className="h-3.5 w-3.5" aria-hidden />
            {t("l.attemptsN", { n: lead.attempts })} · {t(`lead.outcome_${lead.lastCallOutcome}`)}
            {lead.lastContactAt ? ` · ${fmtDateTime(lead.lastContactAt)}` : ""}
          </p>
        ) : null}
        {waiting ? (
          <p className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs font-medium text-amber-800">
            <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {t("gs.waiting")} {lead.nextFollowUpAt ? fmtDateTime(lead.nextFollowUpAt) : ""}
          </p>
        ) : null}

        {/* call buttons */}
        <div className="flex gap-2">
          <Button asChild className="h-12 flex-1 text-base">
            <a href={`tel:${lead.id}`}>
              <PhoneCall className="h-5 w-5" aria-hidden />
              {t("l.call")}
            </a>
          </Button>
          <Button asChild variant="outline" className="h-12 flex-1 text-base">
            <a
              href={`https://wa.me/${lead.id.replace("+", "")}?text=${encodeURIComponent(t("l.waText"))}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="h-5 w-5" aria-hidden />
              {t("l.whatsapp")}
            </a>
          </Button>
        </div>

        {/* outcome chips */}
        <div>
          <Label className="text-xs text-muted-foreground">{t("gs.whatHappened")}</Label>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {(["answered", "no_answer", "busy", "off", "callback", "wrong"] as const).map((o) => (
              <Chip
                key={o}
                active={outcome === o}
                label={t(`lead.outcome_${o}`)}
                tone={OUTCOME_TONE[o]}
                onClick={() => pickOutcome(o)}
              />
            ))}
          </div>
        </div>

        {/* follow-up quick chips */}
        {needFup ? (
          <div>
            <Label className="text-xs text-muted-foreground">{t("lc.nextFUp")}</Label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {[1, 2, 3, 7].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => quick(d)}
                  className="min-h-[40px] rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-medium text-emerald-700"
                >
                  +{d}d
                </button>
              ))}
              {followUp ? (
                <span className="ml-1 self-center text-xs text-emerald-700">{fmtDateTime(followUp)}</span>
              ) : null}
            </div>
          </div>
        ) : null}

        <Input
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 500))}
          placeholder={t("lc.notePh")}
          className="h-10"
          aria-label={t("c.note")}
        />

        {outcome === "wrong" ? (
          <Button variant="destructive" className="h-12 w-full text-base" disabled={saving} onClick={() => void markWrong()}>
            {saving ? t("c.loading") : t("gs.markWrong")}
          </Button>
        ) : (
          <Button className="h-12 w-full text-base" disabled={!canSave || saving} onClick={() => void save()}>
            {saving ? t("c.loading") : t("gs.saveCall")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------------- step 2 · interest ---------------- */

function StepInterest({ lead, t, onSaved }: { lead: LeadDetail; t: (k: string, vars?: Record<string, string | number>) => string; onSaved: () => void }) {
  const [interest, setInterest] = useState<Interest | "">("");
  const [budget, setBudget] = useState(lead.budget ?? "");
  const [area, setArea] = useState(lead.preferredArea ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (lead.interest) setInterest(lead.interest);
    setBudget(lead.budget ?? "");
    setArea(lead.preferredArea ?? "");
  }, [lead.interest, lead.budget, lead.preferredArea]);

  async function save() {
    if (!interest) return;
    setSaving(true);
    try {
      const json: Record<string, unknown> = { interest };
      if (budget.trim()) json.budget = budget.trim();
      if (area.trim()) json.preferredArea = area.trim();
      if (lead.stage === "contacted" && interest !== "none") json.stage = "interested";
      await api(`/leads/${lead.id}`, { method: "PATCH", json });
      toast.success(t("gs.saved"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-emerald-500/30">
      <CardContent className="space-y-3 py-4">
        <StepTitle n={t("gs.stepN", { n: 2 })} title={t("gs.s2")} hint={t("gs.s2Hint")} />
        <div className="grid grid-cols-2 gap-2">
          {INTERESTS.map((i) => (
            <Chip
              key={i}
              active={interest === i}
              label={t(`lead.interest_${i}`)}
              tone={INTEREST_TONE[i]}
              onClick={() => setInterest(i)}
            />
          ))}
        </div>
        {interest && interest !== "none" ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs text-muted-foreground" htmlFor="gs-budget">
                {t("l.budget")} ({t("c.optional")})
              </Label>
              <Input
                id="gs-budget"
                value={budget}
                onChange={(e) => setBudget(e.target.value.slice(0, 100))}
                className="mt-1 h-10"
                placeholder="3-4 Lakh"
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground" htmlFor="gs-area">
                {t("l.area")} ({t("c.optional")})
              </Label>
              <Input
                id="gs-area"
                value={area}
                onChange={(e) => setArea(e.target.value.slice(0, 100))}
                className="mt-1 h-10"
                placeholder="Mirpur"
              />
            </div>
          </div>
        ) : null}
        {interest === "none" ? (
          <p className="rounded-lg bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground">{t("gs.noneHint")}</p>
        ) : null}
        <Button className="h-12 w-full text-base" disabled={!interest || saving} onClick={() => void save()}>
          {saving ? t("c.loading") : t("gs.next")}
        </Button>
      </CardContent>
    </Card>
  );
}

/* ---------------- step 3 · visit ---------------- */

function StepVisit({
  lead,
  users,
  meId,
  t,
  fmtDate,
  onSaved,
}: {
  lead: LeadDetail;
  users: StepUserLite[];
  meId: string;
  t: (k: string, vars?: Record<string, string | number>) => string;
  fmtDate: (v: string, withYear?: boolean) => string;
  onSaved: () => void;
}) {
  const scheduled = lead.visitDate !== null && lead.visitDate !== undefined;
  const [date, setDate] = useState(lead.visitDate ?? "");
  const [time, setTime] = useState(lead.visitTime ?? "");
  const [hostId, setHostId] = useState(lead.visitHostId ?? lead.ownerId ?? meId);
  const [saving, setSaving] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);

  const salesUsers = useMemo(() => users.filter((u) => u.role === "sales" || u.role === "admin"), [users]);

  async function schedule() {
    if (!date || !hostId) return;
    setSaving(true);
    try {
      await api(`/leads/${lead.id}`, {
        method: "PATCH",
        json: {
          visitDate: date,
          visitTime: time || null,
          visitHostId: hostId,
          visitStatus: "planned",
          stage: "visit_scheduled",
        },
      });
      toast.success(t("gs.visitSaved"));
      setRescheduling(false);
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  async function setResult(status: "done" | "no_show") {
    setSaving(true);
    try {
      const json: Record<string, unknown> = { visitStatus: status };
      if (status === "done") json.stage = "visited";
      await api(`/leads/${lead.id}`, { method: "PATCH", json });
      toast.success(t("gs.saved"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  if (scheduled && !rescheduling) {
    return (
      <Card className="border-emerald-500/30">
        <CardContent className="space-y-3 py-4">
          <StepTitle
            n={t("gs.stepN", { n: 3 })}
            title={t("gs.s3")}
            hint={`${t("l.visitCard")} · ${fmtDate(lead.visitDate ?? "", false)}${lead.visitTime ? ` · ${lead.visitTime}` : ""}`}
          />
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="h-12 text-base"
              disabled={saving}
              onClick={() => void setResult("done")}
            >
              <Check className="h-5 w-5" aria-hidden />
              {t("gs.visited")}
            </Button>
            <Button
              variant="outline"
              className="h-12 text-base text-rose-700"
              disabled={saving}
              onClick={() => void setResult("no_show")}
            >
              {t("gs.noShow")}
            </Button>
          </div>
          <Button
            variant="ghost"
            className="h-10 w-full text-sm text-muted-foreground"
            disabled={saving}
            onClick={() => {
              setDate(lead.visitDate ?? "");
              setTime(lead.visitTime ?? "");
              setRescheduling(true);
            }}
          >
            {t("gs.reschedule")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-emerald-500/30">
      <CardContent className="space-y-3 py-4">
        <StepTitle
          n={t("gs.stepN", { n: 3 })}
          title={rescheduling ? t("gs.reschedule") : t("gs.s3")}
          hint={t("gs.s3Hint")}
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs text-muted-foreground" htmlFor="gs-vdate">
              {t("l.visitDate")} <span className="text-rose-600">*</span>
            </Label>
            <Input
              id="gs-vdate"
              type="date"
              value={date}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 h-10"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground" htmlFor="gs-vtime">
              {t("l.visitTime")}
            </Label>
            <Input
              id="gs-vtime"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="mt-1 h-10"
            />
          </div>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground" htmlFor="gs-host">
            {t("l.host")} <span className="text-rose-600">*</span>
          </Label>
          <select
            id="gs-host"
            value={hostId}
            onChange={(e) => setHostId(e.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {salesUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
        <Button className="h-12 w-full text-base" disabled={!date || !hostId || saving} onClick={() => void schedule()}>
          {saving ? t("c.loading") : t("gs.schedule")}
        </Button>
      </CardContent>
    </Card>
  );
}

/* ---------------- step 4 · close ---------------- */

const LOST_QUICK = ["gs.lbudget", "gs.lfar", "gs.lni", "gs.lother"];

function StepClose({ lead, t, onSaved }: { lead: LeadDetail; t: (k: string, vars?: Record<string, string | number>) => string; onSaved: () => void }) {
  const [lostReason, setLostReason] = useState("");
  const [wastedReason, setWastedReason] = useState<WastedReason | "">("");
  const [saving, setSaving] = useState(false);

  async function won() {
    setSaving(true);
    try {
      await api(`/leads/${lead.id}`, { method: "PATCH", json: { converted: "yes" } });
      toast.success(t("gs.wonSaved"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  async function lost() {
    if (!lostReason.trim()) return;
    setSaving(true);
    try {
      await api(`/leads/${lead.id}`, {
        method: "PATCH",
        json: { converted: "no", lostReason: lostReason.trim() },
      });
      toast.success(t("gs.saved"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  async function waste() {
    if (!wastedReason) return;
    setSaving(true);
    try {
      await api(`/leads/${lead.id}`, {
        method: "PATCH",
        json: { wasted: true, wastedReason },
      });
      toast.success(t("l.wastedSet"));
      onSaved();
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-emerald-500/30">
      <CardContent className="space-y-3 py-4">
        <StepTitle n={t("gs.stepN", { n: 4 })} title={t("gs.s4")} hint={t("gs.s4Hint")} />
        <Button className="h-12 w-full bg-emerald-600 text-base" disabled={saving} onClick={() => void won()}>
          <Check className="h-5 w-5" aria-hidden />
          {t("gs.won")}
        </Button>

        <div className="space-y-2 rounded-xl border p-3">
          <p className="text-xs font-semibold text-muted-foreground">{t("gs.lostBlock")}</p>
          <div className="flex flex-wrap gap-2">
            {LOST_QUICK.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={lostReason === t(k)}
                onClick={() => setLostReason(t(k))}
                className={`min-h-[36px] rounded-full border px-3 text-sm ${
                  lostReason === t(k)
                    ? "border-rose-500/50 bg-rose-500/15 text-rose-700"
                    : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                }`}
              >
                {t(k)}
              </button>
            ))}
          </div>
          <Input
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value.slice(0, 300))}
            placeholder={t("gs.lostPh")}
            className="h-10"
            aria-label={t("l.lostReason")}
          />
          <Button variant="outline" className="h-11 w-full" disabled={!lostReason.trim() || saving} onClick={() => void lost()}>
            {t("gs.closeLost")}
          </Button>
        </div>

        <div className="space-y-2 rounded-xl border border-dashed p-3">
          <p className="text-xs font-semibold text-muted-foreground">{t("gs.wastedBlock")}</p>
          <div className="flex flex-wrap gap-2">
            {WASTED_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={wastedReason === r}
                onClick={() => setWastedReason(wastedReason === r ? "" : (r as WastedReason))}
                className={`min-h-[36px] rounded-full border px-3 text-sm ${
                  wastedReason === r
                    ? "border-amber-500/50 bg-amber-500/15 text-amber-800"
                    : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                }`}
              >
                {t(`l.wreason_${r}`)}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            className="h-11 w-full text-amber-800"
            disabled={!wastedReason || saving}
            onClick={() => void waste()}
          >
            {t("gs.cantWork")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------------- closed banner ---------------- */

function ClosedBanner({ lead, t, fmtDate }: { lead: LeadDetail; t: (k: string, vars?: Record<string, string | number>) => string; fmtDate: (v: string) => string }) {
  if (lead.stage === "converted") {
    return (
      <Card className="border-emerald-500/40 bg-emerald-500/5">
        <CardContent className="flex items-center gap-3 py-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Check className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-semibold text-emerald-700">{t("gs.doneWon")}</p>
            {lead.convertedAt ? (
              <p className="text-xs text-muted-foreground">{fmtDate(lead.convertedAt)}</p>
            ) : null}
          </div>
        </CardContent>
      </Card>
    );
  }
  if (lead.stage === "lost") {
    return (
      <Card className="border-rose-500/30 bg-rose-500/5">
        <CardContent className="flex items-center gap-3 py-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-600 text-white">
            <Flag className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-semibold text-rose-700">{t("gs.doneLost")}</p>
            {lead.lostReason ? <p className="text-xs text-muted-foreground">{lead.lostReason}</p> : null}
          </div>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card className="border-amber-500/40 bg-amber-500/5">
      <CardContent className="flex items-center gap-3 py-4">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-600 text-white">
          <Flag className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-semibold text-amber-800">{t("l.wasted")}</p>
          <p className="text-xs text-muted-foreground">
            {lead.wastedReview === "pending" ? t("l.wastedPending") : t("l.wastedConfirmed")}
            {lead.wastedReason ? ` · ${lead.wastedReason}` : ""}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------------- the guided flow ---------------- */

export function LeadSteps({
  lead,
  users,
  meId,
  onSaved,
  onLogCall,
}: {
  lead: LeadDetail;
  users: StepUserLite[];
  meId: string;
  onSaved: () => void;
  onLogCall: () => void;
}) {
  const { t, fmtDate, fmtDateTime } = useI18n();
  const step = stepOf(lead);

  return (
    <div className="space-y-3">
      {/* live mini status */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-muted/50 p-2.5">
        <span className="text-sm font-semibold">{lead.name}</span>
        <span className="text-xs text-muted-foreground">{prettyPhone(lead.phone)}</span>
        <StageBadge stage={lead.stage} />
        {lead.interest ? <InterestBadge interest={lead.interest} /> : null}
      </div>

      {step === 0 ? (
        <ClosedBanner lead={lead} t={t} fmtDate={fmtDate} />
      ) : (
        <>
          <StepDots current={step} t={t} />
          {step === 1 ? (
            <StepContact lead={lead} t={t} fmtDateTime={fmtDateTime} onSaved={onSaved} />
          ) : step === 2 ? (
            <StepInterest lead={lead} t={t} onSaved={onSaved} />
          ) : step === 3 ? (
            <StepVisit lead={lead} users={users} meId={meId} t={t} fmtDate={fmtDate} onSaved={onSaved} />
          ) : (
            <StepClose lead={lead} t={t} onSaved={onSaved} />
          )}
          {/* always-available escape hatch */}
          {step !== 1 ? (
            <button
              type="button"
              onClick={onLogCall}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50"
            >
              <Phone className="h-4 w-4" aria-hidden />
              {t("gs.logAnother")}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
