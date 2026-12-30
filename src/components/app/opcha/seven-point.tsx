"use client";
// OP CHA module 2-b — the 7 key customer points card (spec §5): stage,
// contacted-by, answered, interest, visit, host and conversion, all in one
// compact block with semantic badges. Also exports the client-side lead DTO
// type shared by the leads / sales-home / log-call screens and a helper that
// maps ApiClientError codes to translated toasts.
import { toast } from "sonner";
import { Check, Phone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ApiClientError } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { Lead } from "@/lib/opcha/types";
import { Badge, InterestBadge, OutcomeBadge, StageBadge, VisitBadge } from "./ui-bits";
import type { ReactNode } from "react";

/** Lead DTO enriched with the resolved names the list/detail endpoints add. */
export type LeadDetail = Lead & {
  ownerName?: string | null;
  hostName?: string | null;
  uploadedByName?: string | null;
  wastedByName?: string | null;
};

/** Toast an API error, translating known module codes (err.<code>). */
export function toastApiError(e: unknown, t: (k: string) => string): void {
  if (e instanceof ApiClientError) {
    const key = `err.${e.code}`;
    const msg = t(key);
    toast.error(msg === key ? t("c.error") : msg);
  } else {
    toast.error(t("c.error"));
  }
}

function Point({ n, label, children }: { n: number; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 py-2">
      <span
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600/10 text-[11px] font-bold text-emerald-700"
        aria-hidden
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">{children}</div>
      </div>
    </div>
  );
}

function NotSet({ label }: { label: string }) {
  return <span className="text-sm text-muted-foreground/70">{label}</span>;
}

export function SevenPointCard({
  lead,
  names,
}: {
  lead: LeadDetail;
  names: Map<string, { name: string; role: string }>;
}) {
  const { t, fmtDate, fmtDateTime } = useI18n();
  const firstBy = lead.firstContactById ? names.get(lead.firstContactById)?.name ?? lead.ownerName : null;
  const host = lead.hostName ?? (lead.visitHostId ? names.get(lead.visitHostId)?.name ?? null : null);

  return (
    <Card>
      <CardContent className="grid grid-cols-1 gap-x-6 py-4 sm:grid-cols-2">
        <Point n={1} label={t("l.stage")}>
          <StageBadge stage={lead.stage} />
        </Point>
        <Point n={2} label={t("l.p2")}>
          {lead.contacted ? (
            <>
              <Check className="h-4 w-4 text-emerald-600" aria-hidden />
              <span className="text-sm">{firstBy ?? t("l.notSet")}</span>
              {lead.lastContactAt ? (
                <span className="text-xs text-muted-foreground">{fmtDateTime(lead.lastContactAt)}</span>
              ) : null}
            </>
          ) : (
            <NotSet label={t("l.notSet")} />
          )}
        </Point>
        <Point n={3} label={t("l.p3")}>
          {lead.lastCallOutcome ? (
            <>
              <OutcomeBadge outcome={lead.lastCallOutcome} />
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Phone className="h-3 w-3" aria-hidden />
                {lead.attempts}
              </span>
            </>
          ) : (
            <NotSet label={t("l.notSet")} />
          )}
        </Point>
        <Point n={4} label={t("l.interest")}>
          {lead.interest ? (
            <>
              <InterestBadge interest={lead.interest} />
              {lead.budget ? <span className="text-xs text-muted-foreground">{lead.budget}</span> : null}
              {lead.preferredArea ? (
                <span className="text-xs text-muted-foreground">{lead.preferredArea}</span>
              ) : null}
            </>
          ) : (
            <NotSet label={t("l.notSet")} />
          )}
        </Point>
        <Point n={5} label={t("l.p5")}>
          {lead.visitDate ? (
            <>
              <span className="text-sm">{fmtDate(lead.visitDate, false)}</span>
              {lead.visitTime ? <span className="text-sm">{lead.visitTime}</span> : null}
              {lead.visitStatus ? <VisitBadge status={lead.visitStatus} /> : null}
            </>
          ) : (
            <NotSet label={t("l.notSet")} />
          )}
        </Point>
        <Point n={6} label={t("l.host")}>
          {host ? <span className="text-sm">{host}</span> : <NotSet label={t("l.notSet")} />}
        </Point>
        <Point n={7} label={t("l.converted")}>
          {lead.converted === "yes" ? (
            <>
              <Badge tone="emerald">{t("lead.stage_converted")}</Badge>
              {lead.convertedAt ? (
                <span className="text-xs text-muted-foreground">{fmtDate(lead.convertedAt)}</span>
              ) : null}
            </>
          ) : lead.converted === "no" || lead.stage === "lost" ? (
            <>
              <Badge tone="rose">{t("l.convertedNo")}</Badge>
              {lead.lostReason ? (
                <span className="text-xs text-muted-foreground">{lead.lostReason}</span>
              ) : null}
            </>
          ) : (
            <NotSet label={t("l.notSet")} />
          )}
        </Point>
      </CardContent>
    </Card>
  );
}
