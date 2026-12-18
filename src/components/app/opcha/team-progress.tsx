"use client";
// OP CHA — TeamProgressScreen (admin/ops/viewer): a date picker (default
// today) → GET /daily/overview?date= and one card per member with submission
// times + late badges, status count chips, a completion ring and (admin) an
// inline "Assign task" dialog reusing POST /tasks/assign.
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { addDays, dhakaToday } from "@/lib/opcha/time";
import { TASK_CATEGORIES, type Role, type UserLite } from "@/lib/opcha/types";
import { Badge, EmptyState, SkeletonRows } from "./ui-bits";
import { apiErrText } from "./today";
import type { ScreenProps } from "./shared";

interface OverviewRow {
  userId: string;
  name: string;
  role: Role;
  morningAt: string | null;
  eveningAt: string | null;
  morningLate: boolean;
  eveningLate: boolean;
  counts: { planned: number; done: number; partial: number; not_done: number };
  completionPct: number;
}

interface OverviewResp {
  date: string;
  rows: OverviewRow[];
}

interface AssignDialogForm {
  title: string;
  description: string;
  priority: number;
  category: string;
  dueDate: string;
}

const EMPTY_DIALOG: AssignDialogForm = { title: "", description: "", priority: 2, category: "general", dueDate: "" };

/* ---------------- module-scope subcomponents ---------------- */

function CompletionRing({ pct }: { pct: number }) {
  const { t } = useI18n();
  const r = 26;
  const circ = 2 * Math.PI * r;
  const off = circ - (Math.min(100, Math.max(0, pct)) / 100) * circ;
  const tone = pct >= 66 ? "text-emerald-600" : pct >= 33 ? "text-amber-600" : "text-rose-600";
  return (
    <div
      className="relative h-16 w-16 shrink-0"
      role="img"
      aria-label={`${t("team.completion")} ${pct}%`}
    >
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="6" className="text-muted" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          stroke="currentColor"
          strokeDasharray={circ}
          strokeDashoffset={off}
          className={tone}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-bold tabular-nums">{pct}%</span>
    </div>
  );
}

function MemberCard({
  row,
  isAdmin,
  onAssign,
}: {
  row: OverviewRow;
  isAdmin: boolean;
  onAssign: (u: UserLite) => void;
}) {
  const { t, fmtTime } = useI18n();
  const c = row.counts;
  const total = c.planned + c.done + c.partial + c.not_done;
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{row.name}</p>
            <p className="text-xs text-muted-foreground">
              {t(`role.${row.role}`)} · {t("task.count", { n: total })}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone={row.morningAt ? (row.morningLate ? "rose" : "teal") : "rose"}>
                {t("team.morning")} · {row.morningAt ? fmtTime(row.morningAt) : t("today.missing")}
              </Badge>
              <Badge tone={row.eveningAt ? (row.eveningLate ? "rose" : "teal") : "rose"}>
                {t("team.evening")} · {row.eveningAt ? fmtTime(row.eveningAt) : t("today.missing")}
              </Badge>
              {row.morningAt && row.morningLate ? <Badge tone="rose">{t("today.late")}</Badge> : null}
              {row.eveningAt && row.eveningLate ? <Badge tone="rose">{t("today.late")}</Badge> : null}
            </div>
          </div>
          <CompletionRing pct={row.completionPct} />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Badge tone="slate">
            {t("task.status_planned")} {c.planned}
          </Badge>
          <Badge tone="emerald">
            {t("task.status_done")} {c.done}
          </Badge>
          <Badge tone="amber">
            {t("task.status_partial")} {c.partial}
          </Badge>
          <Badge tone="rose">
            {t("task.status_not_done")} {c.not_done}
          </Badge>
        </div>

        {isAdmin ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            onClick={() => onAssign({ id: row.userId, name: row.name, role: row.role })}
          >
            <ClipboardPlus className="h-4 w-4" />
            {t("nav.assignTask")}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ---------------- main screen ---------------- */

export function TeamProgressScreen({ user }: ScreenProps) {
  const { t, fmtDate } = useI18n();
  const today = dhakaToday();
  const [day, setDay] = useState(today);
  const [data, setData] = useState<OverviewResp | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [assignFor, setAssignFor] = useState<UserLite | null>(null);
  const [form, setForm] = useState<AssignDialogForm>(EMPTY_DIALOG);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (d: string) =>
      api<OverviewResp>(`/daily/overview?date=${d}`)
        .then((res) => {
          setData(res);
          setLoadErr(false);
        })
        .catch(() => {
          setLoadErr(true);
          toast.error(t("c.error"));
        }),
    [t]
  );

  useEffect(() => {
    void load(day);
  }, [load, day]);

  function openAssign(u: UserLite) {
    setForm(EMPTY_DIALOG);
    setAssignFor(u);
  }

  async function submitAssign() {
    if (!assignFor) return;
    if (!form.title.trim()) {
      toast.error(t("assign.errTitle"));
      return;
    }
    setBusy(true);
    try {
      await api("/tasks/assign", {
        method: "POST",
        json: {
          assigneeId: assignFor.id,
          title: form.title.trim(),
          description: form.description.trim() || undefined,
          priority: form.priority,
          category: form.category,
          dueDate: form.dueDate || undefined,
        },
      });
      toast.success(t("assign.ok"));
      setAssignFor(null);
      await load(day);
    } catch (e) {
      toast.error(apiErrText(e, t));
    } finally {
      setBusy(false);
    }
  }

  const isAdmin = user.role === "admin";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-base font-semibold tracking-tight">{t("team.title")}</h1>
        <span className="text-xs text-muted-foreground">{fmtDate(day)}</span>
      </div>

      {/* date picker + quick prev/next */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          onClick={() => setDay((d) => addDays(d, -1))}
          aria-label={t("c.prev")}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Input
          type="date"
          className="h-11 flex-1"
          value={day}
          max={today}
          onChange={(e) => {
            const v = e.target.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(v)) setDay(v);
          }}
          aria-label={t("c.date")}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          disabled={day >= today}
          onClick={() => setDay((d) => addDays(d, 1))}
          aria-label={t("c.next")}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {/* member cards */}
      {loadErr ? (
        <EmptyState title={t("c.error")} hint={t("err.network")} />
      ) : !data ? (
        <SkeletonRows rows={4} />
      ) : data.rows.length === 0 ? (
        <EmptyState title={t("team.empty")} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.rows.map((row) => (
            <MemberCard key={row.userId} row={row} isAdmin={isAdmin} onAssign={openAssign} />
          ))}
        </div>
      )}

      {/* inline assign dialog (admin only) */}
      <Dialog open={!!assignFor} onOpenChange={(o) => (o ? undefined : setAssignFor(null))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{assignFor ? t("team.assignTo", { name: assignFor.name }) : null}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="tp-title">{t("task.fieldTitle")}</Label>
              <Input
                id="tp-title"
                className="h-11"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder={t("task.titlePh")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tp-desc">{t("task.fieldDesc")}</Label>
              <Textarea
                id="tp-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder={t("task.descPh")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("task.fieldPriority")}</Label>
              <ToggleGroup
                type="single"
                variant="outline"
                className="w-full"
                value={String(form.priority)}
                onValueChange={(v) => v && setForm((f) => ({ ...f, priority: Number(v) }))}
                aria-label={t("task.fieldPriority")}
              >
                {[1, 2, 3, 4].map((p) => (
                  <ToggleGroupItem key={p} value={String(p)} className="h-11 flex-1" aria-label={t(`task.p${p}`)}>
                    P{p}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tp-cat">{t("task.fieldCategory")}</Label>
                <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}>
                  <SelectTrigger id="tp-cat" className="h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`task.cat_${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tp-due">{t("task.fieldDue")}</Label>
                <Input
                  id="tp-due"
                  type="date"
                  className="h-11"
                  value={form.dueDate}
                  min={today}
                  onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="h-11" onClick={() => setAssignFor(null)}>
              {t("c.cancel")}
            </Button>
            <Button type="button" className="h-11" disabled={busy} onClick={() => void submitAssign()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardPlus className="h-4 w-4" />}
              {t("assign.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
