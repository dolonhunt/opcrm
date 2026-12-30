"use client";
// OP CHA — MyTasksScreen: a 14-day date strip (incl. today) and the task list
// for the picked day (GET /tasks?date=) with status/priority/source badges,
// progress, failure reason and pagination.
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { addDays, dhakaToday } from "@/lib/opcha/time";
import { TASK_CATEGORIES, type Paged, type Task } from "@/lib/opcha/types";
import { Badge, EmptyState, PageBar, PriorityBadge, SkeletonRows, TaskStatusBadge } from "./ui-bits";
import type { ScreenProps } from "./shared";

export type TaskWithNames = Task & { assigneeName: string; assignedByName: string | null };
type PagedTasks = Paged<TaskWithNames>;

function lastDays(n: number, today: string): string[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

function catLabel(t: (k: string) => string, c: string): string {
  return (TASK_CATEGORIES as readonly string[]).includes(c) ? t(`task.cat_${c}`) : c;
}

/* ---------------- module-scope subcomponents ---------------- */

function TaskCardRow({ tk, mine }: { tk: TaskWithNames; mine: boolean }) {
  const { t } = useI18n();
  return (
    <li className="space-y-1.5 rounded-xl border p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium leading-snug break-words">{tk.title}</p>
        <TaskStatusBadge status={tk.status} />
      </div>
      <div className="flex flex-wrap gap-1">
        <PriorityBadge priority={tk.priority} />
        <Badge tone="slate">{t(`task.source_${tk.source}`)}</Badge>
        <Badge tone="cyan">{catLabel(t, tk.category)}</Badge>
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
      {tk.note ? <p className="text-xs text-muted-foreground break-words">{tk.note}</p> : null}
      {!mine ? (
        <p className="text-[11px] text-muted-foreground">
          {tk.assigneeName}
          {tk.assignedByName ? ` · ${t("task.assignedBy", { name: tk.assignedByName })}` : ""}
        </p>
      ) : null}
    </li>
  );
}

/* ---------------- main screen ---------------- */

export function MyTasksScreen({ user }: ScreenProps) {
  const { t, fmtDate } = useI18n();
  const today = useMemo(() => dhakaToday(), []);
  const days = useMemo(() => lastDays(14, today), [today]);
  const [day, setDay] = useState(today);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PagedTasks | null>(null);
  const [loadErr, setLoadErr] = useState(false);

  const load = useCallback(
    (d: string, p: number) =>
      api<PagedTasks>(`/tasks?date=${d}&page=${p}`)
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
    void load(day, page);
  }, [load, day, page]);

  function pickDate(d: string) {
    setPage(1);
    setDay(d);
  }

  return (
    <div className="space-y-4">
      {/* header */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-base font-semibold tracking-tight">{t("nav.myTasks")}</h1>
        <span className="text-xs text-muted-foreground">
          {data ? t("task.count", { n: data.total }) : ""}
        </span>
      </div>

      {/* 14-day date strip */}
      <div
        className="flex gap-1.5 overflow-x-auto pb-1 [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30"
        role="group"
        aria-label={t("c.date")}
      >
        {days.map((d) => {
          const selected = d === day;
          const isToday = d === today;
          return (
            <button
              key={d}
              type="button"
              onClick={() => pickDate(d)}
              aria-pressed={selected}
              className={`flex min-h-[44px] min-w-[72px] shrink-0 flex-col items-center justify-center rounded-xl border px-2 text-xs font-medium transition-colors ${
                selected
                  ? "border-emerald-600 bg-emerald-600/10 text-emerald-700"
                  : "bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="leading-tight">{isToday ? t("c.today") : fmtDate(d, false)}</span>
              {isToday ? <span className="mt-0.5 h-1 w-1 rounded-full bg-emerald-600" aria-hidden /> : null}
            </button>
          );
        })}
      </div>

      {/* list */}
      {loadErr ? (
        <Card>
          <CardContent className="space-y-3 p-4">
            <EmptyState title={t("c.error")} hint={t("err.network")} />
            <Button variant="outline" className="h-11 w-full" onClick={() => void load(day, page)}>
              <RefreshCw className="h-4 w-4" />
              {t("task.retry")}
            </Button>
          </CardContent>
        </Card>
      ) : !data ? (
        <SkeletonRows rows={5} />
      ) : data.items.length === 0 ? (
        <EmptyState title={t("mytasks.empty")} hint={t("mytasks.hint")} />
      ) : (
        <>
          <ul className={`max-h-[28rem] space-y-2 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30`}>
            {data.items.map((tk) => (
              <TaskCardRow key={tk.id} tk={tk} mine={tk.assigneeId === user.id} />
            ))}
          </ul>
          {data.total > data.pageSize ? (
            <PageBar
              page={data.page}
              total={data.total}
              pageSize={data.pageSize}
              onPage={(p) => setPage(p)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
