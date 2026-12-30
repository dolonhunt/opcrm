"use client";
// OP CHA — shared UI atoms used across module screens: semantic badges for
// every domain enumeration (single source of color truth), empty states,
// pagination bar and section cards.
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/opcha/i18n";
import type { CallOutcome, Interest, LeadStage, TaskStatus, VisitStatus } from "@/lib/opcha/types";

type Tone = "slate" | "teal" | "amber" | "emerald" | "orange" | "rose" | "cyan" | "green";

const TONES: Record<Tone, string> = {
  slate: "bg-slate-500/10 text-slate-700 border-slate-500/25",
  teal: "bg-teal-500/10 text-teal-700 border-teal-500/25",
  amber: "bg-amber-500/15 text-amber-800 border-amber-500/30",
  emerald: "bg-emerald-500/10 text-emerald-700 border-emerald-500/25",
  orange: "bg-orange-500/15 text-orange-700 border-orange-500/30",
  rose: "bg-rose-500/10 text-rose-700 border-rose-500/25",
  cyan: "bg-cyan-500/10 text-cyan-700 border-cyan-500/25",
  green: "bg-green-600/10 text-green-700 border-green-600/25",
};

export function Badge({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-5 ${TONES[tone]} ${className ?? ""}`}
    >
      {children}
    </span>
  );
}

const STAGE_TONE: Record<LeadStage, Tone> = {
  new: "slate",
  contacted: "teal",
  interested: "amber",
  visit_scheduled: "cyan",
  visited: "green",
  negotiation: "orange",
  converted: "emerald",
  lost: "rose",
};

export function StageBadge({ stage }: { stage: LeadStage }) {
  const { t } = useI18n();
  return <Badge tone={STAGE_TONE[stage]}>{t(`lead.stage_${stage}`)}</Badge>;
}

const OUTCOME_TONE: Record<CallOutcome, Tone> = {
  answered: "emerald",
  callback: "teal",
  no_answer: "slate",
  busy: "amber",
  off: "slate",
  wrong: "rose",
};

export function OutcomeBadge({ outcome }: { outcome: CallOutcome }) {
  const { t } = useI18n();
  return <Badge tone={OUTCOME_TONE[outcome]}>{t(`lead.outcome_${outcome}`)}</Badge>;
}

const INTEREST_TONE: Record<Interest, Tone> = {
  hot: "orange",
  warm: "amber",
  cold: "slate",
  none: "slate",
};

export function InterestBadge({ interest }: { interest: Interest }) {
  const { t } = useI18n();
  return <Badge tone={INTEREST_TONE[interest]}>{t(`lead.interest_${interest}`)}</Badge>;
}

const TASK_TONE: Record<TaskStatus, Tone> = {
  planned: "slate",
  done: "emerald",
  partial: "amber",
  not_done: "rose",
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useI18n();
  return <Badge tone={TASK_TONE[status]}>{t(`task.status_${status}`)}</Badge>;
}

export const PRIORITY_TONE: Record<number, Tone> = { 1: "rose", 2: "amber", 3: "teal", 4: "slate" };

export function PriorityBadge({ priority }: { priority: number }) {
  const { t } = useI18n();
  return <Badge tone={PRIORITY_TONE[priority] ?? "slate"}>{t(`task.p${priority}`)}</Badge>;
}

const VISIT_TONE: Record<VisitStatus, Tone> = {
  planned: "teal",
  done: "emerald",
  rescheduled: "amber",
  no_show: "rose",
};

export function VisitBadge({ status }: { status: VisitStatus }) {
  const { t } = useI18n();
  return <Badge tone={VISIT_TONE[status]}>{t(`lead.visit_${status}`)}</Badge>;
}

export function EmptyState({
  title,
  hint,
  icon: Icon = Inbox,
}: {
  title: string;
  hint?: string;
  icon?: typeof Inbox;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-12 text-center">
      <Icon className="h-8 w-8 text-muted-foreground/60" aria-hidden />
      <p className="text-sm font-medium text-muted-foreground">{title}</p>
      {hint ? <p className="text-xs text-muted-foreground/70">{hint}</p> : null}
    </div>
  );
}

export function PageBar({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (p: number) => void;
}) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between gap-2 pt-2">
      <p className="text-xs text-muted-foreground">
        {t("c.page", { n: page, t: pages })} · {total}
      </p>
      <div className="flex gap-1">
        <Button variant="outline" size="icon" className="h-9 w-9" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("c.prev")}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button variant="outline" size="icon" className="h-9 w-9" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("c.next")}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function Section({
  title,
  right,
  children,
  className,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 py-4 pb-2">
        <CardTitle className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{title}</CardTitle>
        {right}
      </CardHeader>
      <CardContent className="pt-0">{children}</CardContent>
    </Card>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-xl" />
      ))}
    </div>
  );
}
