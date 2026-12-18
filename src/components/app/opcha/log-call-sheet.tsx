"use client";
// OP CHA module 2-b — the "Log call" bottom sheet (spec §6): completable in
// under 30 seconds with one-tap outcome chips, optional interest chips, a
// note, quick +1d/+2d/+3d or custom follow-up pickers (required unless the
// number was wrong) and an optional duration. Used by LeadsScreen AND
// SalesHomeScreen.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/opcha/client";
import { prettyPhone } from "@/lib/opcha/phone";
import { useI18n } from "@/lib/opcha/i18n";
import { CALL_OUTCOMES, INTERESTS } from "@/lib/opcha/types";
import type { Call, CallOutcome, Interest } from "@/lib/opcha/types";
import { OutcomeBadge } from "./ui-bits";
import { toastApiError, type LeadDetail } from "./seven-point";

// Tone recipes mirror the OutcomeBadge tones in ui-bits (single color truth).
const OUTCOME_TONE: Record<CallOutcome, string> = {
  answered: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700",
  callback: "border-teal-500/40 bg-teal-500/15 text-teal-700",
  no_answer: "border-slate-500/40 bg-slate-500/15 text-slate-700",
  busy: "border-amber-500/40 bg-amber-500/15 text-amber-800",
  off: "border-slate-500/40 bg-slate-500/15 text-slate-700",
  wrong: "border-rose-500/40 bg-rose-500/15 text-rose-700",
};

const INTEREST_TONE: Record<Interest, string> = {
  hot: "border-orange-500/40 bg-orange-500/15 text-orange-700",
  warm: "border-amber-500/40 bg-amber-500/15 text-amber-800",
  cold: "border-slate-500/40 bg-slate-500/15 text-slate-700",
  none: "border-slate-500/40 bg-slate-500/15 text-slate-700",
};

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function LogCallSheet({
  lead,
  open,
  onOpenChange,
  onLogged,
}: {
  lead: LeadDetail;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onLogged: (lead: LeadDetail) => void;
}) {
  const { t, fmtDateTime } = useI18n();
  const [outcome, setOutcome] = useState<CallOutcome | "">("");
  const [interest, setInterest] = useState<Interest | "">("");
  const [note, setNote] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [customVal, setCustomVal] = useState("");
  const [duration, setDuration] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    // Reset the call form each time the sheet opens.
    setOutcome("");
    setInterest("");
    setNote("");
    setFollowUp("");
    setCustomVal("");
    setDuration("");
  }, [open]);

  const needFup = outcome !== "" && outcome !== "wrong";
  const canSave = outcome !== "" && (!needFup || followUp !== "");

  // One-tap remark presets — mirrors the team sheet's short notes so sales
  // never has to type long sentences after a call.
  const REMARK_PRESETS = [
    "Interested, will visit office",
    "Interested, callback tomorrow",
    "Asked for price/details on WhatsApp",
    "User busy, need to reach later",
    "Phone busy/no answer",
    "Outside now, call at night 8-9PM",
    "Wants to visit with partner/family",
    "Budget confirmed, discussion continue",
    "Not interested now",
  ];
  function appendPreset(text: string) {
    setNote((n) => (n.trim() ? `${n.trim()} · ${text}` : text).slice(0, 500));
  }
  function quickVisit() {
    const d = new Date(Date.now() + 86400000);
    d.setHours(11, 0, 0, 0);
    setFollowUp(d.toISOString());
    setCustomVal(toLocalInput(d));
    appendPreset("Visit planned tomorrow 11AM");
  }
  async function markConverted() {
    try {
      const res = await api<{ lead: LeadDetail }>(`/leads/${lead.id}`, {
        method: "PATCH",
        json: { converted: "yes" },
      });
      toast.success(t("lc.logged"));
      onOpenChange(false);
      onLogged(res.lead);
    } catch (e) {
      toastApiError(e, t);
    }
  }

  function quick(days: number) {
    const d = new Date(Date.now() + days * 86400000);
    setFollowUp(d.toISOString());
    setCustomVal(toLocalInput(d));
  }

  function onCustom(v: string) {
    setCustomVal(v);
    setFollowUp(v ? new Date(v).toISOString() : "");
  }

  async function save() {
    if (!outcome) {
      toast.error(t("lc.pickOutcome"));
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ call: Call & { byName: string }; lead: LeadDetail }>("/calls", {
        method: "POST",
        json: {
          leadId: lead.id,
          outcome,
          interest: interest || undefined,
          note: note.trim() || undefined,
          nextFollowUpAt: followUp || undefined,
          durationSec: duration ? Number(duration) : undefined,
        },
      });
      toast.success(t("lc.logged"));
      onOpenChange(false);
      onLogged(res.lead);
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[92vh] overflow-y-auto pb-[env(safe-area-inset-bottom)]"
      >
        <SheetHeader className="pb-2">
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <Phone className="h-4 w-4 text-emerald-700" aria-hidden />
            {t("l.logCall")} · {lead.name}
            <span className="text-xs font-normal text-muted-foreground">{prettyPhone(lead.phone)}</span>
          </SheetTitle>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-6">
          {/* outcome — one-tap chips */}
          <div>
            <Label className="text-xs text-muted-foreground">{t("lc.outcome")}</Label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {CALL_OUTCOMES.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOutcome(o)}
                  aria-pressed={outcome === o}
                  className={`min-h-[48px] rounded-xl border px-2 py-2 text-sm font-medium transition-colors ${
                    outcome === o
                      ? OUTCOME_TONE[o]
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {t(`lead.outcome_${o}`)}
                </button>
              ))}
            </div>
          </div>

          {/* interest — optional chips */}
          <div>
            <Label className="text-xs text-muted-foreground">{t("lc.interest")}</Label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {INTERESTS.map((i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setInterest(interest === i ? "" : i)}
                  aria-pressed={interest === i}
                  className={`min-h-[40px] rounded-full border px-3 text-sm transition-colors ${
                    interest === i
                      ? INTEREST_TONE[i]
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {t(`lead.interest_${i}`)}
                </button>
              ))}
            </div>
          </div>

          {/* follow-up */}
          <div>
            <Label className="text-xs text-muted-foreground">
              {t("lc.nextFUp")} <span className="text-rose-600">*</span>
            </Label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {[1, 2, 3].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => quick(d)}
                  className="min-h-[40px] rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-medium text-emerald-700"
                >
                  +{d}d
                </button>
              ))}
              <Input
                type="datetime-local"
                value={customVal}
                onChange={(e) => onCustom(e.target.value)}
                className="h-10 min-w-[190px] flex-1"
                aria-label={t("lc.custom")}
              />
            </div>
            {followUp ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-emerald-700">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                {fmtDateTime(followUp)}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-muted-foreground">
              {needFup ? t("lc.fUpNeeded") : outcome === "wrong" ? t("lc.skipWrong") : ""}
            </p>
          </div>

          {/* quick actions: visit tomorrow / converted */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={quickVisit}
              className="min-h-[40px] rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3 text-sm font-medium text-cyan-700"
            >
              Visit tomorrow 11AM
            </button>
            <button
              type="button"
              onClick={() => void markConverted()}
              className="min-h-[40px] rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-medium text-emerald-700"
            >
              ✓ Converted
            </button>
          </div>

          {/* note with one-tap presets (sheet-style remarks) */}
          <div>
            <Label className="text-xs text-muted-foreground" htmlFor="lc-note">
              Remarks ({t("c.optional")}) — tap a preset or type
            </Label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {REMARK_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => appendPreset(p)}
                  className="min-h-[36px] rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted"
                >
                  {p}
                </button>
              ))}
            </div>
            <Textarea
              id="lc-note"
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 500))}
              placeholder={t("lc.notePh")}
              rows={2}
              className="mt-1.5"
            />
          </div>

          {/* duration */}
          <div className="flex items-center gap-3">
            <Label className="text-xs text-muted-foreground" htmlFor="lc-dur">
              {t("lc.duration")}
            </Label>
            <Input
              id="lc-dur"
              type="number"
              inputMode="numeric"
              min={0}
              max={36000}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="h-10 w-28"
            />
          </div>

          <div className="flex items-center gap-2">
            {lead.lastCallOutcome ? <OutcomeBadge outcome={lead.lastCallOutcome} /> : null}
            <Button
              className="h-12 flex-1 text-base"
              disabled={!canSave || saving}
              onClick={() => void save()}
            >
              {saving ? t("c.loading") : t("c.save")}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
