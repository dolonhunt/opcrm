"use client";
// OP CHA — admin/viewer task dashboard (module 2-d). Completion rings per
// member, week trend, failure-reason chart, 7-day submission heatmap, quick
// date chips and a shortcut into the full reports screen.
import { useEffect, useState } from "react";
import { CalendarClock, FileText, Loader2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import { addDays, dhakaToday } from "@/lib/opcha/time";
import { toast } from "sonner";
import { Badge, EmptyState, Section } from "./ui-bits";
import { useOpchaNav } from "./nav";
import type { ScreenProps } from "./shared";

/* ---------------- local DTOs (mirror /api/opcha/stats) ---------------- */

interface TaskCounts {
  planned: number;
  done: number;
  partial: number;
  not_done: number;
}

interface MemberStat {
  userId: string;
  name: string;
  morningAt: string | null;
  eveningAt: string | null;
  morningLate: boolean;
  eveningLate: boolean;
  counts: TaskCounts;
  completionPct: number;
}

interface TaskDash {
  date: string;
  members: MemberStat[];
  totals: {
    tasks: number;
    done: number;
    partial: number;
    notDone: number;
    completionPct: number;
    onTimePct: number;
    failReasons: { reason: string; count: number }[];
  };
  week: { date: string; tasks: number; done: number; completionPct: number }[];
  submissions: { userId: string; name: string; days: Record<string, { m: 0 | 1 | 2; e: 0 | 1 | 2 }> }[];
}

interface DashState {
  forDate: string;
  task: TaskDash;
  uploadedToday: number;
}

/* ---------------- small hoisted pieces ---------------- */

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
}

function Ring({ pct }: { pct: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, pct));
  const off = c * (1 - v / 100);
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" role="img" aria-label={`${v}%`}>
      <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-muted-foreground/15" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        className="stroke-emerald-600"
        strokeDasharray={c}
        strokeDashoffset={off}
        transform="rotate(-90 32 32)"
      />
      <text x="32" y="36" textAnchor="middle" className="fill-foreground text-[11px] font-bold">
        {v}
      </text>
    </svg>
  );
}

const HEAT_CELL = {
  0: "bg-muted-foreground/15",
  1: "bg-emerald-500",
  2: "bg-amber-500",
} as const;

function heatLabel(v: 0 | 1 | 2, t: (k: string) => string): string {
  return v === 0 ? t("rep.legendNone") : v === 1 ? t("rep.legendOnTime") : t("rep.legendLate");
}

function HeatCell({ day, slot, v, t }: { day: string; slot: string; v: 0 | 1 | 2; t: (k: string) => string }) {
  const txt = `${day} ${slot}: ${heatLabel(v, t)}`;
  return <span className={`h-4 rounded-sm ${HEAT_CELL[v]}`} title={txt} aria-label={txt} role="img" />;
}

/* ---------------- screen ---------------- */

export function AdminDashScreen({ user }: ScreenProps) {
  const { t, fmtDate, fmtNum } = useI18n();
  const nav = useOpchaNav();
  const today = dhakaToday();
  const [date, setDate] = useState<string>(today);
  const [dash, setDash] = useState<DashState | null>(null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [task, leads] = await Promise.all([
          api<TaskDash>(`/stats?scope=tasks&date=${date}`),
          api<{ uploadedToday: number }>(`/stats?scope=leads&date=${date}`),
        ]);
        if (!cancelled) {
          setDash({ forDate: date, task, uploadedToday: leads.uploadedToday });
          setError(false);
        }
      } catch {
        if (!cancelled) {
          setError(true);
          toast.error(t("c.error"));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date, nonce]);

  const stale = !dash || dash.forDate !== date;
  const task = dash?.task;
  const weekDays = task?.week.map((w) => w.date) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight">{t("rep.titleDash")}</h1>
          <p className="text-xs text-muted-foreground">
            {t("rep.completion")} · {fmtDate(date)} · {user.name}
          </p>
        </div>
        <Button variant="outline" size="sm" className="h-11 gap-1.5 px-3" onClick={() => nav.go("reports")}>
          <FileText className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">{t("rep.fullReport")}</span>
        </Button>
      </div>

      {/* date picker + quick chips */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-4">
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value || today)}
            className="h-11 w-auto"
            aria-label={t("c.date")}
          />
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                [today, t("c.today")],
                [addDays(today, -1), t("rep.minus1d")],
                [addDays(today, -7), t("rep.minus7d")],
              ] as const
            ).map(([d, label]) => (
              <Button
                key={d}
                variant={date === d ? "default" : "outline"}
                size="sm"
                className="h-9 rounded-full px-3"
                aria-pressed={date === d}
                onClick={() => setDate(d)}
              >
                {label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card className="p-4">
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-muted-foreground">{t("c.error")}</p>
            <Button variant="outline" className="h-11" onClick={() => setNonce((n) => n + 1)}>
              <Loader2 className="h-4 w-4" aria-hidden />
              {t("c.loading")}
            </Button>
          </div>
        </Card>
      ) : stale || !task ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-56 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : (
        <>
          {/* top stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label={t("rep.completion")} value={`${fmtNum(task.totals.completionPct)}%`} />
            <StatCard label={t("rep.onTime")} value={`${fmtNum(task.totals.onTimePct)}%`} />
            <StatCard label={t("rep.uploadedToday")} value={fmtNum(dash.uploadedToday)} />
            <StatCard
              label={t("rep.tasksDoneOf")}
              value={`${fmtNum(task.totals.done)} / ${fmtNum(task.totals.tasks)}`}
            />
          </div>

          {/* completion per member */}
          <Section title={t("rep.byMember")}>
            {task.members.length === 0 ? (
              <EmptyState title={t("rep.noMembers")} icon={CalendarClock} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {task.members.map((m) => (
                  <div key={m.userId} className="flex items-center gap-3 rounded-xl border p-4">
                    <Ring pct={m.completionPct} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{m.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {t("task.status_done")} {fmtNum(m.counts.done)} · {t("task.status_partial")}{" "}
                        {fmtNum(m.counts.partial)} · {t("task.status_not_done")} {fmtNum(m.counts.not_done)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {m.morningLate ? <Badge tone="amber">{t("rep.lateAm")}</Badge> : null}
                        {m.eveningLate ? <Badge tone="amber">{t("rep.latePm")}</Badge> : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* week trend */}
          <Section title={t("rep.weekTrend")}>
            {task.week.reduce((a, w) => a + w.tasks, 0) === 0 ? (
              <EmptyState title={t("rep.noTasksDay")} />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={task.week} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} tickLine={false} axisLine={false} />
                    <YAxis domain={[0, 100]} tickFormatter={(v: number) => `${v}`} tickLine={false} axisLine={false} />
                    <Tooltip
                      labelFormatter={(label) => fmtDate(String(label))}
                      formatter={(value) => [`${String(value)}%`, t("rep.completion")]}
                    />
                    <Line
                      type="monotone"
                      dataKey="completionPct"
                      name={t("rep.completion")}
                      stroke="#059669"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Section>

          {/* failure reasons */}
          <Section title={t("rep.failReasons")}>
            {task.totals.failReasons.length === 0 ? (
              <EmptyState title={t("rep.noFailed")} />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={task.totals.failReasons}
                    layout="vertical"
                    margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis type="number" allowDecimals={false} allowDuplicatedCategory={false} tickLine={false} axisLine={false} />
                    <YAxis
                      type="category"
                      dataKey="reason"
                      width={110}
                      tickFormatter={(r: string) => t(`task.fail_${r}`)}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fillOpacity: 0.08 }}
                      formatter={(value) => [String(value), t("rep.failReasons")]}
                      labelFormatter={(label) => t(`task.fail_${String(label)}`)}
                    />
                    <Bar dataKey="count" name={t("rep.failReasons")} fill="#059669" radius={[0, 4, 4, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Section>

          {/* submission heatmap */}
          <Section title={t("rep.heatmap")}>
            {task.submissions.length === 0 ? (
              <EmptyState title={t("rep.noMembers")} />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {(
                    [
                      [0, t("rep.legendNone")],
                      [1, t("rep.legendOnTime")],
                      [2, t("rep.legendLate")],
                    ] as const
                  ).map(([v, label]) => (
                    <span key={v} className="inline-flex items-center gap-1.5">
                      <span className={`h-3 w-4 rounded-sm ${HEAT_CELL[v as 0 | 1 | 2]}`} aria-hidden />
                      {label}
                    </span>
                  ))}
                </div>
                <div className="max-w-full overflow-x-auto">
                  <div className="min-w-[400px]">
                    <div className="grid grid-cols-[110px_repeat(7,minmax(36px,1fr))] items-center gap-1 pb-1 text-[10px] text-muted-foreground">
                      <span />
                      {weekDays.map((d) => (
                        <span key={d} className="text-center font-medium" title={fmtDate(d)}>
                          {d.slice(8)}
                        </span>
                      ))}
                    </div>
                    {task.submissions.map((s) => (
                      <div key={s.userId} className="grid grid-cols-[110px_repeat(7,minmax(36px,1fr))] items-center gap-1 py-1">
                        <span className="truncate pr-1 text-xs font-medium">{s.name}</span>
                        {weekDays.map((d) => {
                          const day = s.days[d] ?? { m: 0, e: 0 };
                          return (
                            <span key={d} className="flex items-end justify-center gap-1 py-0.5">
                              <HeatCell day={d} slot={t("rep.am")} v={day.m} t={t} />
                              <HeatCell day={d} slot={t("rep.pm")} v={day.e} t={t} />
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
                <p className="text-[10px] text-muted-foreground">
                  {t("rep.am")} / {t("rep.pm")}
                </p>
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
