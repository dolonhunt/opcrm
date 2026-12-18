"use client";
// OP CHA — reports screen (module 2-d): short management report (table + copy/
// WhatsApp share + DOCX download) and period DOCX report generator.
import { useCallback, useEffect, useState } from "react";
import { Copy, Download, FileText, Loader2, MessageCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/opcha/client";
import { useI18n } from "@/lib/opcha/i18n";
import type { Lang } from "@/lib/opcha/i18n/core";
import { addDays, dhakaToday } from "@/lib/opcha/time";
import { toast } from "sonner";
import { EmptyState, Section } from "./ui-bits";
import type { ScreenProps } from "./shared";

/* ---------------- local DTOs (mirror /api/opcha/report/short) ---------------- */

interface ShortRow {
  userId: string;
  name: string;
  conducted: number;
  answered: number;
  visitTomorrow: number;
  expectedConversion: number;
  followDue: number;
  followDone: number;
  followPending: number;
}

interface ShortReport {
  date: string;
  header: { uploadedToday: number };
  rows: ShortRow[];
  totals: Omit<ShortRow, "userId" | "name">;
  text: string;
}

interface BossReport {
  days: number;
  totalLeads: number;
  contacted: number;
  converted: number;
  visitsDone: number;
  byStage: Record<string, number>;
  byInterest: Record<string, number>;
  byOutcome: Record<string, number>;
  salesWork: { userId: string; name: string; assigned: number; calls: number; answered: number }[];
  opsWork: { userId: string; name: string; uploaded: number }[];
}

/* ---------------- helpers ---------------- */

const LANG_LABEL: Record<Lang, string> = { en: "English", bn: "বাংলা", zh: "中文" };

function LangSelect({ value, onChange }: { value: Lang; onChange: (l: Lang) => void }) {
  const { t } = useI18n();
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Lang)}>
      <SelectTrigger className="h-11 w-[150px]" aria-label={t("rep.reportLang")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(["en", "bn", "zh"] as const).map((l) => (
          <SelectItem key={l} value={l}>
            {LANG_LABEL[l]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

async function downloadDocx(
  body: { kind: "short"; date: string; lang: Lang } | { kind: "period"; from: string; to: string; lang: Lang },
  filename: string
): Promise<void> {
  const res = await fetch("/api/opcha/report/docx", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`http_${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* ---------------- screen ---------------- */

export function ReportsScreen({ user }: ScreenProps) {
  const { t, lang, fmtDate, fmtNum } = useI18n();
  const today = dhakaToday();

  const [shortDate, setShortDate] = useState<string>(today);
  const [shortLang, setShortLang] = useState<Lang>(lang);
  const [shortData, setShortData] = useState<ShortReport | null>(null);
  const [shortLoading, setShortLoading] = useState(false);
  const [shortEmpty, setShortEmpty] = useState(false);
  const [shortDlBusy, setShortDlBusy] = useState(false);

  const [periodFrom, setPeriodFrom] = useState<string>(() => addDays(today, -6));
  const [periodTo, setPeriodTo] = useState<string>(today);
  const [periodLang, setPeriodLang] = useState<Lang>(lang);
  const [periodBusy, setPeriodBusy] = useState(false);

  const [boss, setBoss] = useState<BossReport | null>(null);
  const [bossLoading, setBossLoading] = useState(false);
  const loadBoss = useCallback(async () => {
    setBossLoading(true);
    try {
      setBoss(await api<BossReport>("/report/boss?days=30"));
    } catch {
      toast.error(t("c.error"));
    } finally {
      setBossLoading(false);
    }
  }, [t]);
  useEffect(() => {
    void loadBoss();
  }, [loadBoss]);

  async function generateShort() {
    setShortLoading(true);
    setShortEmpty(false);
    try {
      const data = await api<ShortReport>(`/report/short?date=${shortDate}&lang=${shortLang}`);
      setShortData(data);
      if (data.rows.length === 0) setShortEmpty(true);
    } catch {
      toast.error(t("c.error"));
    } finally {
      setShortLoading(false);
    }
  }

  async function copyText() {
    if (!shortData) return;
    try {
      await navigator.clipboard.writeText(shortData.text);
      toast.success(t("c.copied"));
    } catch {
      toast.error(t("c.error"));
    }
  }

  function shareWhatsapp() {
    if (!shortData) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(shortData.text)}`, "_blank", "noopener");
  }

  async function downloadShort() {
    setShortDlBusy(true);
    try {
      await downloadDocx(
        { kind: "short", date: shortDate, lang: shortLang },
        `opcha-short-${shortDate}-${shortLang}.docx`
      );
      toast.success(t("rep.downloaded"));
    } catch {
      toast.error(t("rep.docxFailed"));
    } finally {
      setShortDlBusy(false);
    }
  }

  async function downloadPeriod() {
    setPeriodBusy(true);
    try {
      await downloadDocx(
        { kind: "period", from: periodFrom, to: periodTo, lang: periodLang },
        `opcha-period-${periodFrom}-${periodTo}-${periodLang}.docx`
      );
      toast.success(t("rep.downloaded"));
    } catch {
      toast.error(t("rep.docxFailed"));
    } finally {
      setPeriodBusy(false);
    }
  }

  const periodValid = periodFrom <= periodTo;

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <h1 className="text-lg font-bold tracking-tight">{t("rep.titleReports")}</h1>
        <p className="text-xs text-muted-foreground">
          {user.name} · {fmtDate(today)}
        </p>
      </div>

      {/* -------- boss overview: every lead status + sales work -------- */}
      <Section title="Boss Overview — Lead Status & Team Work">
        <div className="space-y-4">
          {bossLoading && !boss ? (
            <Skeleton className="h-40 rounded-xl" />
          ) : !boss ? (
            <EmptyState title={t("c.error")} icon={FileText} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Total Leads", value: boss.totalLeads },
                  { label: "Contacted", value: boss.contacted },
                  { label: "Visits Done", value: boss.visitsDone },
                  { label: "Converted", value: boss.converted },
                ].map((s) => (
                  <Card key={s.label}>
                    <CardContent className="p-4">
                      <p className="text-2xl font-bold tabular-nums">{fmtNum(s.value)}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{s.label}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>

              <div>
                <p className="pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Leads by Stage</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(boss.byStage)
                    .sort((a, b) => b[1] - a[1])
                    .map(([stage, count]) => (
                      <span key={stage} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs">
                        {stage}: <strong className="tabular-nums">{fmtNum(count)}</strong>
                      </span>
                    ))}
                  {Object.keys(boss.byStage).length === 0 ? <span className="text-sm text-muted-foreground">—</span> : null}
                </div>
              </div>

              <div>
                <p className="pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Sales Team Work (last {boss.days} days)</p>
                {boss.salesWork.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No sales assignments yet.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Person</TableHead>
                        <TableHead className="text-right">Leads</TableHead>
                        <TableHead className="text-right">Calls</TableHead>
                        <TableHead className="text-right">Answered</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {boss.salesWork.map((r) => (
                        <TableRow key={r.userId}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtNum(r.assigned)}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtNum(r.calls)}</TableCell>
                          <TableCell className="text-right tabular-nums">{fmtNum(r.answered)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              {boss.opsWork.length > 0 ? (
                <div>
                  <p className="pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Ops Uploads (last {boss.days} days)</p>
                  <div className="flex flex-wrap gap-1.5">
                    {boss.opsWork.map((r) => (
                      <span key={r.userId} className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs">
                        {r.name}: <strong className="tabular-nums">{fmtNum(r.uploaded)}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              <Button variant="outline" className="h-11" onClick={() => void loadBoss()} disabled={bossLoading}>
                {bossLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                Refresh
              </Button>
            </>
          )}
        </div>
      </Section>

      {/* -------- short report -------- */}
      <Section title={t("rep.shortReport")}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="short-date">
                {t("c.date")}
              </label>
              <Input
                id="short-date"
                type="date"
                value={shortDate}
                onChange={(e) => setShortDate(e.target.value || today)}
                className="h-11 w-auto"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="short-lang">
                {t("rep.reportLang")}
              </label>
              <LangSelect value={shortLang} onChange={setShortLang} />
            </div>
            <Button className="h-11 gap-1.5" onClick={() => void generateShort()} disabled={shortLoading}>
              {shortLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileText className="h-4 w-4" aria-hidden />}
              {shortLoading ? t("rep.generating") : t("rep.generate")}
            </Button>
          </div>

          {shortLoading ? (
            <Skeleton className="h-64 rounded-xl" />
          ) : !shortData ? (
            <EmptyState title={t("rep.noDataDay")} icon={FileText} />
          ) : shortEmpty ? (
            <EmptyState title={t("rep.noDataDay")} icon={FileText} />
          ) : (
            <>
              <p className="text-sm font-medium">
                {t("rep.leadsUploaded")}: <span className="tabular-nums">{fmtNum(shortData.header.uploadedToday)}</span>
              </p>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[110px]">{t("rep.nameLbl")}</TableHead>
                    <TableHead className="text-right">
                      {t("rep.conducted")} ({t("rep.answered")})
                    </TableHead>
                    <TableHead className="text-right">{t("rep.visitTomorrow")}</TableHead>
                    <TableHead className="text-right">{t("rep.expectedConversion")}</TableHead>
                    <TableHead className="text-right">
                      {t("rep.followPrev")} ({t("rep.due")}/{t("rep.doneShort")}/{t("rep.pending")})
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shortData.rows.map((r) => (
                    <TableRow key={r.userId}>
                      <TableCell className="font-medium">{r.name}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtNum(r.conducted)} ({fmtNum(r.answered)})
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNum(r.visitTomorrow)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNum(r.expectedConversion)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtNum(r.followDue)} / {fmtNum(r.followDone)} / {fmtNum(r.followPending)}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/50">
                    <TableCell className="font-semibold">{t("rep.teamTotal")}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {fmtNum(shortData.totals.conducted)} ({fmtNum(shortData.totals.answered)})
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {fmtNum(shortData.totals.visitTomorrow)}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {fmtNum(shortData.totals.expectedConversion)}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {fmtNum(shortData.totals.followDue)} / {fmtNum(shortData.totals.followDone)} /{" "}
                      {fmtNum(shortData.totals.followPending)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>

              <Card>
                <CardContent className="p-4">
                  <p className="pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {t("rep.whatsappPreview")}
                  </p>
                  <div className="whitespace-pre-wrap rounded-lg bg-muted/60 p-3 font-mono text-sm leading-relaxed">
                    {shortData.text}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="outline" className="h-11 gap-1.5" onClick={() => void copyText()}>
                      <Copy className="h-4 w-4" aria-hidden />
                      {t("c.copy")}
                    </Button>
                    <Button variant="outline" className="h-11 gap-1.5" onClick={shareWhatsapp}>
                      <MessageCircle className="h-4 w-4" aria-hidden />
                      {t("rep.shareWhatsapp")}
                    </Button>
                    <Button className="h-11 gap-1.5" onClick={() => void downloadShort()} disabled={shortDlBusy}>
                      {shortDlBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : (
                        <Download className="h-4 w-4" aria-hidden />
                      )}
                      {t("rep.downloadDocx")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </Section>

      {/* -------- period report -------- */}
      <Section title={t("rep.periodReport")}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground" htmlFor="period-from">
              {t("rep.from")}
            </label>
            <Input
              id="period-from"
              type="date"
              value={periodFrom}
              onChange={(e) => setPeriodFrom(e.target.value || addDays(today, -6))}
              className="h-11 w-auto"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground" htmlFor="period-to">
              {t("rep.to")}
            </label>
            <Input
              id="period-to"
              type="date"
              value={periodTo}
              onChange={(e) => setPeriodTo(e.target.value || today)}
              className="h-11 w-auto"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground" htmlFor="period-lang">
              {t("rep.reportLang")}
            </label>
            <LangSelect value={periodLang} onChange={setPeriodLang} />
          </div>
          <Button
            className="h-11 gap-1.5"
            onClick={() => void downloadPeriod()}
            disabled={periodBusy || !periodValid}
            title={periodValid ? undefined : t("rep.to")}
          >
            {periodBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Send className="h-4 w-4" aria-hidden />
            )}
            {periodBusy ? t("rep.generating") : t("rep.downloadDocx")}
          </Button>
        </div>
      </Section>
    </div>
  );
}
