"use client";
// OP CHA module 2-b — ops Upload Leads wizard (spec §6): (1) paste or pick a
// CSV, (2) map columns (auto-detected from the header), (3) preview with
// per-row valid / invalid-phone / in-file-duplicate status, (4) import in
// chunks of 200 via POST /api/opcha/leads/import and show the result counts
// with an expandable skipped-rows list.
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/opcha/client";
import { normPhone } from "@/lib/opcha/phone";
import { useI18n } from "@/lib/opcha/i18n";
import { Badge, EmptyState, Section } from "./ui-bits";
import type { ScreenProps } from "./shared";
import { toastApiError } from "./seven-point";

const MAX_ROWS = 2000;
const CHUNK = 200;

const EXAMPLE_CSV = "name,phone,source,note\nKarim Uddin,01712345678,facebook,Asked for price\nRina Akter,01812345679,website,";

type FieldKey = "name" | "phone" | "source" | "note" | "budget" | "shop" | "area" | "email" | "status" | "occupation" | "assignedName";

const HEADER_ALIASES: Record<FieldKey, string[]> = {
  name: ["name", "naam", "নাম", "full name", "lead name", "姓名"],
  phone: ["phone", "mobile", "number", "phone number", "contact", "ফোন", "মোবাইল", "电话", "手机", "号码"],
  source: ["source", "channel", "সোর্স", "来源"],
  note: ["note", "notes", "remark", "comment", "নোট", "মন্তব্য", "备注"],
  // Meta Instant Form export / master-sheet columns:
  budget: ["what_is_your_investment_budget?", "investment budget", "budget", "investment"],
  shop: ["do_you_own_a_shop_or_can_you_rent_one?", "own or rent", "shop", "own a shop"],
  area: ["preferred_area", "preferred area", "area", "location", "interested location"],
  email: ["email", "email address", "mail"],
  // Legacy tracker sheet columns:
  status: ["status"],
  occupation: ["occupation"],
  assignedName: ["assigned to", "assigned person (comment)", "assigned person"],
};

interface ImportResult {
  created: number;
  duplicates: number;
  dupInFile: number;
  invalid: number;
  invalidRows: { row: number; name: string; phone: string; reason: string }[];
}

type PreviewStatus = "valid" | "invalid_phone" | "dup_in_file" | "invalid";

interface PreviewRow {
  name: string;
  phone: string;
  source: string;
  note: string;
  budget: string;
  shop: string;
  area: string;
  email: string;
  sheetStatus: string;
  occupation: string;
  assignedName: string;
  status: PreviewStatus;
}

/** Small robust CSV parser: handles quoted fields, "" escapes and newlines inside quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

function detect(firstRow: string[]): { mapping: Record<FieldKey, string>; hasHeader: boolean } {
  const norm = firstRow.map((c) => c.trim().toLowerCase());
  const find = (aliases: string[]) => norm.findIndex((c) => aliases.includes(c));
  const idx: Record<FieldKey, number> = {
    name: find(HEADER_ALIASES.name),
    phone: find(HEADER_ALIASES.phone),
    source: find(HEADER_ALIASES.source),
    note: find(HEADER_ALIASES.note),
    budget: find(HEADER_ALIASES.budget),
    shop: find(HEADER_ALIASES.shop),
    area: find(HEADER_ALIASES.area),
    email: find(HEADER_ALIASES.email),
    status: find(HEADER_ALIASES.status),
    occupation: find(HEADER_ALIASES.occupation),
    assignedName: find(HEADER_ALIASES.assignedName),
  };
  const anyHit = Object.values(idx).some((v) => v >= 0);
  const phoneInFirst = firstRow.some((c) => normPhone(c) !== null);
  const hasHeader = anyHit || !phoneInFirst;
  return {
    mapping: {
      name: idx.name >= 0 ? String(idx.name) : "0",
      phone: idx.phone >= 0 ? String(idx.phone) : "1",
      source: idx.source >= 0 ? String(idx.source) : "",
      note: idx.note >= 0 ? String(idx.note) : "",
      budget: idx.budget >= 0 ? String(idx.budget) : "",
      shop: idx.shop >= 0 ? String(idx.shop) : "",
      area: idx.area >= 0 ? String(idx.area) : "",
      email: idx.email >= 0 ? String(idx.email) : "",
      status: idx.status >= 0 ? String(idx.status) : "",
      occupation: idx.occupation >= 0 ? String(idx.occupation) : "",
      assignedName: idx.assignedName >= 0 ? String(idx.assignedName) : "",
    },
    hasHeader,
  };
}

function StatusBadge({ status }: { status: PreviewStatus }) {
  const { t } = useI18n();
  const label =
    status === "valid"
      ? t("u.valid")
      : status === "dup_in_file"
        ? t("u.dupInFile")
        : status === "invalid_phone"
          ? t("u.invalidPhone")
          : t("u.invalidC");
  return <Badge tone={status === "valid" ? "emerald" : status === "dup_in_file" ? "amber" : "rose"}>{label}</Badge>;
}

function CountCard({ value, label }: { value: number; label: string }) {
  const { fmtNum } = useI18n();
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xl font-bold tabular-nums">{fmtNum(value)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

function FieldSelect({
  label,
  required,
  value,
  onChange,
  cols,
  dataRows,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  cols: number;
  dataRows: string[][];
}) {
  const { t } = useI18n();
  return (
    <div>
      <Label className="text-xs">
        {label}
        {required ? <span className="text-rose-600"> *</span> : null}
      </Label>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger className="mt-1 h-11">
          <SelectValue placeholder={t("c.none")} />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: cols }).map((_, i) => (
            <SelectItem key={i} value={String(i)}>
              {t("u.colN", { n: i + 1 })} · {(dataRows[0]?.[i] ?? "").trim().slice(0, 16)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function UploadScreen(_props: ScreenProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<"input" | "map" | "preview" | "result">("input");
  const [paste, setPaste] = useState("");
  const [dataRows, setDataRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<FieldKey, string>>({ name: "0", phone: "1", source: "", note: "", budget: "", shop: "", area: "", email: "", status: "", occupation: "", assignedName: "" });
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [showSkipped, setShowSkipped] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function parseInput(text: string) {
    const rows = parseCsv(text.replace(/^\uFEFF/, ""));
    if (rows.length === 0) {
      toast.error(t("u.noRows"));
      return;
    }
    const { mapping: m, hasHeader } = detect(rows[0]);
    const data = (hasHeader ? rows.slice(1) : rows).filter((r) => r.some((c) => c.trim() !== ""));
    if (data.length === 0) {
      toast.error(t("u.noRows"));
      return;
    }
    setMapping(m);
    setDataRows(data.slice(0, MAX_ROWS));
    setStep("map");
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    parseInput(await f.text());
  }

  const cols = useMemo(
    () => Math.max(1, ...dataRows.map((r) => r.length)),
    [dataRows]
  );

  const preview = useMemo<PreviewRow[]>(() => {
    const idx = {
      name: mapping.name === "" ? -1 : Number(mapping.name),
      phone: mapping.phone === "" ? -1 : Number(mapping.phone),
      source: mapping.source === "" ? -1 : Number(mapping.source),
      note: mapping.note === "" ? -1 : Number(mapping.note),
      budget: mapping.budget === "" ? -1 : Number(mapping.budget),
      shop: mapping.shop === "" ? -1 : Number(mapping.shop),
      area: mapping.area === "" ? -1 : Number(mapping.area),
      email: mapping.email === "" ? -1 : Number(mapping.email),
      status: mapping.status === "" ? -1 : Number(mapping.status),
      occupation: mapping.occupation === "" ? -1 : Number(mapping.occupation),
      assignedName: mapping.assignedName === "" ? -1 : Number(mapping.assignedName),
    };
    const seen = new Set<string>();
    return dataRows.map((r) => {
      const name = (r[idx.name] ?? "").trim();
      const phone = (r[idx.phone] ?? "").trim();
      const source = idx.source >= 0 ? (r[idx.source] ?? "").trim() : "";
      const note = idx.note >= 0 ? (r[idx.note] ?? "").trim() : "";
      const budget = idx.budget >= 0 ? (r[idx.budget] ?? "").trim() : "";
      const shop = idx.shop >= 0 ? (r[idx.shop] ?? "").trim() : "";
      const area = idx.area >= 0 ? (r[idx.area] ?? "").trim() : "";
      const email = idx.email >= 0 ? (r[idx.email] ?? "").trim() : "";
      const sheetStatus = idx.status >= 0 ? (r[idx.status] ?? "").trim() : "";
      const occupation = idx.occupation >= 0 ? (r[idx.occupation] ?? "").trim() : "";
      const assignedName = idx.assignedName >= 0 ? (r[idx.assignedName] ?? "").trim() : "";
      let status: PreviewStatus = "valid";
      if (!name) status = "invalid";
      else {
        const norm = normPhone(phone);
        if (!norm) status = "invalid_phone";
        else if (seen.has(norm)) status = "dup_in_file";
        else seen.add(norm);
      }
      return { name, phone, source, note, budget, shop, area, email, sheetStatus, occupation, assignedName, status };
    });
  }, [dataRows, mapping]);

  const counts = useMemo(() => {
    const valid = preview.filter((p) => p.status === "valid").length;
    const dup = preview.filter((p) => p.status === "dup_in_file").length;
    const bad = preview.filter((p) => p.status === "invalid_phone" || p.status === "invalid").length;
    return { valid, dup, bad };
  }, [preview]);

  const mappedOk = mapping.name !== "" && mapping.phone !== "";
  const sendableCount = counts.valid + counts.dup;

  async function runImport() {
    setImporting(true);
    const agg: ImportResult = { created: 0, duplicates: 0, dupInFile: 0, invalid: 0, invalidRows: [] };
    try {
      const sendable = preview
        .filter((p) => p.status === "valid" || p.status === "dup_in_file")
        .map((p) => ({
          name: p.name,
          phone: p.phone,
          source: p.source || undefined,
          note: p.note || undefined,
          budget: p.budget || undefined,
          preferredArea: p.area || undefined,
          email: p.email || undefined,
          shop: p.shop || undefined,
          status: p.sheetStatus || undefined,
          occupation: p.occupation || undefined,
          assignedName: p.assignedName || undefined,
        }));
      for (let i = 0; i < sendable.length; i += CHUNK) {
        const res = await api<ImportResult>("/leads/import", {
          method: "POST",
          json: { rows: sendable.slice(i, i + CHUNK) },
        });
        agg.created += res.created;
        agg.duplicates += res.duplicates;
        agg.dupInFile += res.dupInFile;
        agg.invalid += res.invalid;
        agg.invalidRows.push(...res.invalidRows.map((r) => ({ ...r, row: r.row + i })));
      }
      const badRows = preview
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => p.status === "invalid" || p.status === "invalid_phone");
      agg.invalid += badRows.filter(({ p }) => p.status === "invalid").length;
      agg.invalidRows.push(
        ...badRows
          .filter(({ p }) => p.status === "invalid")
          .map(({ p, i }) => ({ row: i, name: p.name, phone: p.phone, reason: "invalid" }))
      );
      setResult(agg);
      setStep("result");
      toast.success(t("u.importDone"));
    } catch (e) {
      toastApiError(e, t);
    } finally {
      setImporting(false);
    }
  }

  function startOver() {
    setStep("input");
    setPaste("");
    setDataRows([]);
    setResult(null);
    setShowSkipped(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div className="space-y-4">
      {step === "input" ? (
        <Section title={t("u.stepInput")}>
          <Textarea
            rows={6}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={t("u.pastePh")}
            className="font-mono text-xs"
            aria-label={t("u.pastePh")}
          />
          <div className="mt-3 space-y-2">
            <input
              ref={fileRef}
              id="u-file"
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={(e) => void onFile(e)}
              className="hidden"
            />
            <Button asChild variant="outline" className="h-11 w-full">
              <label htmlFor="u-file" className="cursor-pointer">
                <FileUp className="h-4 w-4" aria-hidden />
                {t("u.orFile")}
              </label>
            </Button>
            <Button className="h-11 w-full" disabled={!paste.trim()} onClick={() => parseInput(paste)}>
              {t("u.parse")}
            </Button>
          </div>
          <div className="mt-4 rounded-lg border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">{t("u.formatHint")}</p>
            <p className="mt-1.5 text-xs font-medium text-muted-foreground">{t("u.example")}</p>
            <pre className="mt-1 overflow-x-auto rounded-md bg-background p-2 text-[11px] leading-relaxed">
              {EXAMPLE_CSV}
            </pre>
          </div>
        </Section>
      ) : null}

      {step === "map" ? (
        <Section title={t("u.stepMap")}>
          <div className="grid grid-cols-2 gap-3">
            <FieldSelect
              label={t("u.nameCol")}
              required
              value={mapping.name}
              onChange={(v) => setMapping((m) => ({ ...m, name: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label={t("u.phoneCol")}
              required
              value={mapping.phone}
              onChange={(v) => setMapping((m) => ({ ...m, phone: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label={t("u.sourceCol")}
              value={mapping.source}
              onChange={(v) => setMapping((m) => ({ ...m, source: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label={t("u.noteCol")}
              value={mapping.note}
              onChange={(v) => setMapping((m) => ({ ...m, note: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label="Investment budget"
              value={mapping.budget}
              onChange={(v) => setMapping((m) => ({ ...m, budget: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label="Own / rent shop"
              value={mapping.shop}
              onChange={(v) => setMapping((m) => ({ ...m, shop: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label="Preferred area"
              value={mapping.area}
              onChange={(v) => setMapping((m) => ({ ...m, area: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label="Email"
              value={mapping.email}
              onChange={(v) => setMapping((m) => ({ ...m, email: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label="Status (sheet)"
              value={mapping.status}
              onChange={(v) => setMapping((m) => ({ ...m, status: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label="Occupation"
              value={mapping.occupation}
              onChange={(v) => setMapping((m) => ({ ...m, occupation: v }))}
              cols={cols}
              dataRows={dataRows}
            />
            <FieldSelect
              label="Assigned person"
              value={mapping.assignedName}
              onChange={(v) => setMapping((m) => ({ ...m, assignedName: v }))}
              cols={cols}
              dataRows={dataRows}
            />
          </div>
          <Button className="mt-4 h-11 w-full" disabled={!mappedOk} onClick={() => setStep("preview")}>
            {t("c.next")}
          </Button>
          <Button variant="ghost" className="mt-1 h-11 w-full" onClick={() => setStep("input")}>
            {t("c.back")}
          </Button>
        </Section>
      ) : null}

      {step === "preview" ? (
        <Section
          title={t("u.stepPreview")}
          right={
            <span className="text-xs text-muted-foreground">
              {counts.valid} {t("u.valid")} · {counts.bad} {t("u.invalidC")} · {counts.dup} {t("u.dupInFile")}
            </span>
          }
        >
          {preview.length === 0 ? (
            <EmptyState title={t("u.noRows")} />
          ) : (
            <div className="max-h-96 overflow-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted/80">
                  <tr>
                    <th className="p-2 text-left font-medium">{t("c.name")}</th>
                    <th className="p-2 text-left font-medium">{t("c.phone")}</th>
                    <th className="p-2 text-left font-medium">{t("u.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.slice(0, 200).map((p, i) => (
                    <tr key={i} className="border-t">
                      <td className="max-w-[45%] truncate p-2">{p.name || "—"}</td>
                      <td className="p-2 whitespace-nowrap">{p.phone || "—"}</td>
                      <td className="p-2">
                        <StatusBadge status={p.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Button
            className="mt-4 h-11 w-full"
            disabled={importing || sendableCount === 0}
            onClick={() => void runImport()}
          >
            {importing ? t("u.importing") : t("u.importN", { n: sendableCount })}
          </Button>
          <Button variant="ghost" className="mt-1 h-11 w-full" onClick={() => setStep("map")}>
            {t("c.back")}
          </Button>
        </Section>
      ) : null}

      {step === "result" && result ? (
        <Section title={t("u.stepResult")}>
          <div className="grid grid-cols-2 gap-2">
            <CountCard value={result.created} label={t("u.created")} />
            <CountCard value={result.duplicates} label={t("u.existing")} />
            <CountCard value={result.dupInFile} label={t("u.dupInFileC")} />
            <CountCard value={result.invalid} label={t("u.invalidC")} />
          </div>
          <Button
            variant="outline"
            className="mt-4 h-11 w-full"
            onClick={() => setShowSkipped(!showSkipped)}
          >
            {t("u.skippedRows")} ({result.invalidRows.length})
          </Button>
          {showSkipped ? (
            <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
              {result.invalidRows.map((r, i) => (
                <li key={i} className="rounded-lg border p-2 text-xs">
                  <p className="font-medium">
                    {t("u.row")} {r.row + 1}: {r.name || "—"}
                  </p>
                  <p className="text-muted-foreground">
                    {r.phone || "—"} ·{" "}
                    {r.reason === "invalid_phone"
                      ? t("u.invalidPhone")
                      : r.reason === "dup_in_file"
                        ? t("u.dupInFile")
                        : t("u.invalidC")}
                  </p>
                </li>
              ))}
              {result.invalidRows.length === 0 ? (
                <li className="p-2 text-xs text-muted-foreground">—</li>
              ) : null}
            </ul>
          ) : null}
          <Button className="mt-4 h-11 w-full" onClick={startOver}>
            {t("u.startOver")}
          </Button>
        </Section>
      ) : null}
    </div>
  );
}
