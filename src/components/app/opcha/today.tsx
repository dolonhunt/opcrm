"use client";
// OP CHA — TodayScreen: the member's daily flow.
//  · no morning plan yet  → assigned-task chips + morning plan editor
//    (prefilled from yesterday's next-day plan) → POST /daily/morning
//  · morning in, evening pending → per-task status/progress/fail-reason
//    editor, unplanned extras, next-day plan, day summary → POST /daily/evening
//  · both submitted → results summary card.
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, ApiClientError } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import {
  FAIL_REASONS,
  TASK_CATEGORIES,
  type DailyLog,
  type NextDayPlanItem,
  type Task,
} from "@/lib/opcha/types";
import {
  Badge,
  EmptyState,
  PriorityBadge,
  Section,
  SkeletonRows,
  TaskStatusBadge,
} from "./ui-bits";
import type { ScreenProps } from "./shared";

/* ---------------- shared client DTOs + helpers (exported for siblings) ---------------- */

export interface TodayBundle {
  date: string;
  log: DailyLog | null;
  tasks: Task[];
  yesterdayPlan: NextDayPlanItem[];
}

/** Map an ApiClientError code to its i18n message (err.<code>, fallback c.error). */
export function apiErrText(e: unknown, t: (k: string) => string): string {
  if (e instanceof ApiClientError) {
    const key = `err.${e.code}`;
    const s = t(key);
    return s === key ? t("c.error") : s;
  }
  return t("c.error");
}

interface PlanRow {
  key: string;
  title: string;
  priority: number;
  category: string;
}

interface Draft {
  status: "done" | "partial" | "not_done" | null;
  progress: number;
  note: string;
  failReason: string;
  failNote: string;
}

let rowSeq = 0;
function newRow(title = "", priority = 2, category = "general"): PlanRow {
  return { key: `row-${++rowSeq}`, title, priority, category };
}

function initDrafts(tasks: Task[]): Record<string, Draft> {
  const out: Record<string, Draft> = {};
  for (const tk of tasks) {
    out[tk.id] = {
      status: tk.status === "done" || tk.status === "partial" || tk.status === "not_done" ? tk.status : null,
      progress: tk.progress,
      note: tk.note ?? "",
      failReason: tk.failReason ?? "",
      failNote: tk.failNote ?? "",
    };
  }
  return out;
}

const SCROLL = "max-h-96 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30";

/* ---------------- module-scope subcomponents ---------------- */

function LogBadges({ log }: { log: DailyLog | null }) {
  const { t, fmtTime } = useI18n();
  const items: { label: string; at: string | null; late: boolean }[] = [
    { label: t("today.morning"), at: log?.morningAt ?? null, late: log?.morningLate ?? false },
    { label: t("today.evening"), at: log?.eveningAt ?? null, late: log?.eveningLate ?? false },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <Badge tone={it.at ? "teal" : "rose"}>
            {it.label} · {it.at ? fmtTime(it.at) : t("today.missing")}
          </Badge>
          {it.at && it.late ? <Badge tone="rose">{t("today.late")}</Badge> : null}
        </span>
      ))}
    </div>
  );
}

function AssignedChips({ tasks }: { tasks: Task[] }) {
  const { t } = useI18n();
  if (tasks.length === 0) return null;
  return (
    <ul className={`space-y-2 ${SCROLL}`}>
      {tasks.map((tk) => (
        <li key={tk.id} className="flex items-start gap-2 rounded-xl border border-dashed bg-muted/30 px-3 py-2">
          <PriorityBadge priority={tk.priority} />
          <span className="min-w-0 flex-1 text-sm leading-snug break-words">{tk.title}</span>
        </li>
      ))}
    </ul>
  );
}

function PlanRowsEditor({
  rows,
  withCategory,
  onRow,
  onRemove,
}: {
  rows: PlanRow[];
  withCategory: boolean;
  onRow: (key: string, patch: Partial<PlanRow>) => void;
  onRemove: (key: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.key} className="space-y-2 rounded-xl border p-3">
          <div className="flex items-center gap-2">
            <Input
              value={r.title}
              onChange={(e) => onRow(r.key, { title: e.target.value })}
              placeholder={t("today.titlePh")}
              aria-label={t("task.fieldTitle")}
              className="h-11 flex-1"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-11 w-11 shrink-0"
              onClick={() => onRemove(r.key)}
              aria-label={t("task.remove")}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              variant="outline"
              className="flex-1"
              value={String(r.priority)}
              onValueChange={(v) => v && onRow(r.key, { priority: Number(v) })}
              aria-label={t("task.fieldPriority")}
            >
              {[1, 2, 3, 4].map((p) => (
                <ToggleGroupItem key={p} value={String(p)} className="h-10 flex-1" aria-label={t(`task.p${p}`)}>
                  P{p}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {withCategory ? (
              <Select value={r.category} onValueChange={(v) => onRow(r.key, { category: v })}>
                <SelectTrigger className="h-11 w-40" aria-label={t("task.fieldCategory")}>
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
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function EveningTaskRow({ task, draft, onDraft }: { task: Task; draft: Draft; onDraft: (d: Draft) => void }) {
  const { t } = useI18n();
  const st = draft.status;
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <div className="space-y-1">
        <p className="text-sm font-medium leading-snug break-words">{task.title}</p>
        <div className="flex flex-wrap gap-1">
          <PriorityBadge priority={task.priority} />
          <Badge tone="slate">{t(`task.source_${task.source}`)}</Badge>
        </div>
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        className="w-full"
        value={st ?? ""}
        onValueChange={(v) => v && onDraft({ ...draft, status: v as Draft["status"] })}
        aria-label={t("today.markAll")}
      >
        <ToggleGroupItem value="done" className="h-10 flex-1">
          {t("task.status_done")}
        </ToggleGroupItem>
        <ToggleGroupItem value="partial" className="h-10 flex-1">
          {t("task.status_partial")}
        </ToggleGroupItem>
        <ToggleGroupItem value="not_done" className="h-10 flex-1">
          {t("task.status_not_done")}
        </ToggleGroupItem>
      </ToggleGroup>

      {st === "partial" || st === "not_done" ? (
        <div className="space-y-2 rounded-lg bg-muted/40 p-2.5">
          <div className="space-y-1">
            <Label className="text-xs">{t("task.failReason")}</Label>
            <Select value={draft.failReason} onValueChange={(v) => onDraft({ ...draft, failReason: v })}>
              <SelectTrigger className="h-11 w-full" aria-label={t("task.failReason")}>
                <SelectValue placeholder={t("task.pickReason")} />
              </SelectTrigger>
              <SelectContent>
                {FAIL_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`task.fail_${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{t("task.failNote")}</Label>
            <Textarea
              rows={2}
              maxLength={140}
              value={draft.failNote}
              onChange={(e) => onDraft({ ...draft, failNote: e.target.value })}
              placeholder={t("task.failNotePh")}
              aria-label={t("task.failNote")}
            />
            <p className="text-right text-[11px] text-muted-foreground">
              {t("task.charsLeft", { n: 140 - draft.failNote.length })}
            </p>
          </div>
        </div>
      ) : null}

      {st === "partial" ? (
        <div className="space-y-1.5">
          <Label className="text-xs">{t("task.progressVal", { n: draft.progress })}</Label>
          <Slider
            value={[draft.progress]}
            onValueChange={(v) => onDraft({ ...draft, progress: v[0] ?? 0 })}
            max={100}
            step={5}
            aria-label={t("task.progress")}
          />
        </div>
      ) : null}

      <Input
        value={draft.note}
        onChange={(e) => onDraft({ ...draft, note: e.target.value })}
        placeholder={t("c.note")}
        aria-label={t("c.note")}
        className="h-11"
      />
    </div>
  );
}

function DoneSummary({ bundle }: { bundle: TodayBundle }) {
  const { t } = useI18n();
  const log = bundle.log;
  return (
    <>
      <Section title={t("today.dayDone")}>
        {bundle.tasks.length === 0 ? (
          <EmptyState title={t("today.noTasks")} hint={t("today.noTasksHint")} />
        ) : (
          <ul className="space-y-2">
            {bundle.tasks.map((tk) => (
              <li key={tk.id} className="space-y-1.5 rounded-xl border p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-sm font-medium leading-snug break-words">{tk.title}</p>
                  <TaskStatusBadge status={tk.status} />
                </div>
                {tk.progress > 0 ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{t("task.progress")}</span>
                      <span>{tk.progress}%</span>
                    </div>
                    <Progress value={tk.progress} aria-label={t("task.progress")} />
                  </div>
                ) : null}
                {tk.failReason ? <Badge tone="rose">{t(`task.fail_${tk.failReason}`)}</Badge> : null}
                {tk.failNote ? <p className="text-xs text-muted-foreground break-words">{tk.failNote}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {log?.nextDayPlan.length ? (
        <Section title={t("today.nextDay")}>
          <ul className="space-y-2">
            {log.nextDayPlan.map((p, i) => (
              <li key={`${p.title}-${i}`} className="flex items-center gap-2 rounded-xl border p-3">
                <PriorityBadge priority={p.priority} />
                <span className="min-w-0 flex-1 text-sm break-words">{p.title}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {log?.summary ? (
        <Section title={t("today.summary")}>
          <p className="text-sm text-muted-foreground break-words">{log.summary}</p>
        </Section>
      ) : null}
    </>
  );
}

/* ---------------- main screen ---------------- */

export function TodayScreen(_props: ScreenProps) {
  const { t, fmtDate } = useI18n();
  const [bundle, setBundle] = useState<TodayBundle | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mRows, setMRows] = useState<PlanRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [extras, setExtras] = useState<PlanRow[]>([]);
  const [nextDay, setNextDay] = useState<PlanRow[]>([]);
  const [summary, setSummary] = useState("");

  const load = useCallback(
    () =>
      api<TodayBundle>("/daily/today")
        .then((b) => {
          setBundle(b);
          setLoadErr(false);
          if (!b.log?.morningAt) {
            setMRows((prev) =>
              prev.length > 0
                ? prev
                : b.yesterdayPlan.length > 0
                  ? b.yesterdayPlan.map((p) => newRow(p.title, p.priority))
                  : [newRow()]
            );
          }
          if (b.log?.morningAt && !b.log.eveningAt) {
            setDrafts((prev) => (Object.keys(prev).length > 0 ? prev : initDrafts(b.tasks)));
          }
        })
        .catch(() => {
          setLoadErr(true);
        }),
    []
  );

  useEffect(() => {
    void load();
  }, [load]);

  function setMRow(key: string, patch: Partial<PlanRow>) {
    setMRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function setExtra(key: string, patch: Partial<PlanRow>) {
    setExtras((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function setPlan(key: string, patch: Partial<PlanRow>) {
    setNextDay((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function setDraft(id: string, d: Draft) {
    setDrafts((prev) => ({ ...prev, [id]: d }));
  }

  async function submitMorning() {
    const items = mRows.map((r) => ({ title: r.title.trim(), priority: r.priority, category: r.category }));
    if (items.length === 0 || items.some((i) => !i.title)) {
      toast.error(t("today.errTitle"));
      return;
    }
    setBusy(true);
    try {
      const b = await api<TodayBundle>("/daily/morning", { method: "POST", json: { items } });
      setBundle(b);
      setMRows([]);
      toast.success(t("today.morningOk"));
    } catch (e) {
      toast.error(apiErrText(e, t));
    } finally {
      setBusy(false);
    }
  }

  async function submitEvening() {
    if (!bundle) return;
    const tasks = bundle.tasks;
    if (tasks.length > 0 && tasks.some((tk) => !drafts[tk.id]?.status)) {
      toast.error(t("today.markAll"));
      return;
    }
    const updates: {
      taskId: string;
      status: "done" | "partial" | "not_done";
      progress?: number;
      note?: string;
      failReason?: string;
      failNote?: string;
    }[] = [];
    for (const tk of tasks) {
      const d = drafts[tk.id];
      if (!d?.status) continue;
      const u: (typeof updates)[number] = { taskId: tk.id, status: d.status };
      if (d.status === "partial") u.progress = d.progress;
      if (d.note.trim()) u.note = d.note.trim();
      if (d.status !== "done") {
        const note = d.failNote.trim();
        if (!d.failReason || !note || note.length > 140) {
          toast.error(t("err.fail_reason_required"));
          return;
        }
        u.failReason = d.failReason;
        u.failNote = note;
      }
      updates.push(u);
    }
    const extrasOut = extras
      .filter((e) => e.title.trim())
      .map((e) => ({ title: e.title.trim(), priority: e.priority }));
    const planOut = nextDay
      .filter((p) => p.title.trim())
      .map((p) => ({ title: p.title.trim(), priority: p.priority }));
    setBusy(true);
    try {
      const b = await api<TodayBundle>("/daily/evening", {
        method: "POST",
        json: { updates, extras: extrasOut, nextDayPlan: planOut, summary: summary.trim() || undefined },
      });
      setBundle(b);
      setDrafts({});
      setExtras([]);
      setNextDay([]);
      setSummary("");
      toast.success(t("today.eveningOk"));
    } catch (e) {
      toast.error(apiErrText(e, t));
    } finally {
      setBusy(false);
    }
  }

  if (loadErr) {
    return (
      <Card>
        <CardContent className="space-y-3 p-4">
          <EmptyState title={t("c.error")} hint={t("err.network")} />
          <Button variant="outline" className="h-11 w-full" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" />
            {t("task.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!bundle) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-xl" />
        <SkeletonRows rows={4} />
      </div>
    );
  }

  const morningDone = !!bundle.log?.morningAt;
  const eveningDone = !!bundle.log?.eveningAt;
  const assigned = bundle.tasks.filter((tk) => tk.source === "assigned");

  return (
    <div className="space-y-4">
      {/* header: date + log state badges */}
      <Card>
        <CardContent className="space-y-2 p-4">
          <h1 className="text-base font-semibold tracking-tight">
            {t("today.heading", { date: fmtDate(bundle.date, false) })}
          </h1>
          <LogBadges log={bundle.log} />
        </CardContent>
      </Card>

      {/* MORNING */}
      {!morningDone ? (
        <>
          {assigned.length > 0 ? (
            <Section title={t("today.assignedToday")}>
              <AssignedChips tasks={assigned} />
            </Section>
          ) : null}
          <Section
            title={t("today.planForToday")}
            right={
              bundle.yesterdayPlan.length > 0 ? (
                <span className="text-[11px] text-muted-foreground">{t("today.prefilledHint")}</span>
              ) : null
            }
          >
            <div className="space-y-3">
              <PlanRowsEditor rows={mRows} withCategory onRow={setMRow} onRemove={(k) => setMRows((p) => p.filter((r) => r.key !== k))} />
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                onClick={() => setMRows((p) => [...p, newRow()])}
              >
                <Plus className="h-4 w-4" />
                {t("today.addTask")}
              </Button>
              <Button
                type="button"
                className="h-11 w-full"
                disabled={busy || mRows.length === 0}
                onClick={() => void submitMorning()}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {t("today.submitMorning")}
              </Button>
            </div>
          </Section>
        </>
      ) : null}

      {/* EVENING */}
      {morningDone && !eveningDone ? (
        <Section title={t("today.evening")}>
          <div className="space-y-4">
            {bundle.tasks.length === 0 ? (
              <EmptyState title={t("today.noTasks")} hint={t("today.noTasksHint")} />
            ) : (
              <div className={`space-y-3 ${SCROLL}`}>
                {bundle.tasks.map((tk) => (
                  <EveningTaskRow
                    key={tk.id}
                    task={tk}
                    draft={
                      drafts[tk.id] ?? { status: null, progress: tk.progress, note: "", failReason: "", failNote: "" }
                    }
                    onDraft={(d) => setDraft(tk.id, d)}
                  />
                ))}
              </div>
            )}

            {/* extra (unplanned) tasks */}
            <div className="space-y-2 rounded-xl border border-dashed p-3">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("today.extras")}</p>
              <PlanRowsEditor
                rows={extras}
                withCategory={false}
                onRow={setExtra}
                onRemove={(k) => setExtras((p) => p.filter((r) => r.key !== k))}
              />
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                onClick={() => setExtras((p) => [...p, newRow()])}
              >
                <Plus className="h-4 w-4" />
                {t("today.addExtra")}
              </Button>
            </div>

            {/* next-day plan */}
            <div className="space-y-2 rounded-xl border border-dashed p-3">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("today.nextDay")}</p>
              <PlanRowsEditor
                rows={nextDay}
                withCategory={false}
                onRow={setPlan}
                onRemove={(k) => setNextDay((p) => p.filter((r) => r.key !== k))}
              />
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full"
                onClick={() => setNextDay((p) => [...p, newRow()])}
              >
                <Plus className="h-4 w-4" />
                {t("today.addNextDay")}
              </Button>
            </div>

            {/* day summary */}
            <div className="space-y-1">
              <Label htmlFor="today-summary">{t("today.summary")}</Label>
              <Textarea
                id="today-summary"
                rows={3}
                maxLength={2000}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder={t("today.summaryPh")}
              />
            </div>

            <Button type="button" className="h-11 w-full" disabled={busy} onClick={() => void submitEvening()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("today.submitEvening")}
            </Button>
          </div>
        </Section>
      ) : null}

      {/* BOTH SUBMITTED */}
      {morningDone && eveningDone ? <DoneSummary bundle={bundle} /> : null}
    </div>
  );
}
