// OP CHA — DOCX generation (spec §9). POST /api/opcha/report/docx
//   { kind: "short", date, lang }                      -> daily short report
//   { kind: "period", from, to, lang }                 -> period report
// Roles: admin / viewer / ops. Fonts per spec: ascii/hAnsi Calibri, eastAsia
// "Noto Sans SC", cs "Noto Sans Bengali"; table header rows shaded 1F3A5F
// with white bold text. All user-facing strings are translated per lang.
import { db } from "@/lib/db";
import { readJson, fail } from "@/lib/opcha/http";
import { requireUser } from "@/lib/opcha/auth";
import { addDays, dhakaDateTime, dhakaToday, daysBetween } from "@/lib/opcha/time";
import { FINAL_STAGES, LEAD_STAGES } from "@/lib/opcha/types";
import type { Lang } from "@/lib/opcha/i18n/core";
import { coreI18n } from "@/lib/opcha/i18n/core";
import { reportsI18n } from "@/lib/opcha/i18n/reports";
import { z } from "zod";
import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

export const runtime = "nodejs";

const LOCALE: Record<Lang, string> = { en: "en-GB", bn: "bn-BD", zh: "zh-CN" };
const FONT = { ascii: "Calibri", hAnsi: "Calibri", eastAsia: "Noto Sans SC", cs: "Noto Sans Bengali" };
const HEADER_FILL = "1F3A5F";
const TOTAL_FILL = "F2F2F2";
const GRID = { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
const TABLE_BORDERS = {
  top: GRID,
  bottom: GRID,
  left: GRID,
  right: GRID,
  insideHorizontal: GRID,
  insideVertical: GRID,
};
const CELL_MARGINS = { top: 60, bottom: 60, left: 100, right: 100 };

function T(lang: Lang, key: string): string {
  return reportsI18n[lang][key] ?? coreI18n[lang][key] ?? reportsI18n.en[key] ?? coreI18n.en[key] ?? key;
}

function N(lang: Lang, n: number): string {
  try {
    return new Intl.NumberFormat(LOCALE[lang]).format(n);
  } catch {
    return String(n);
  }
}

function dhakaDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(d);
}

/* ---------------- docx building blocks ---------------- */

function run(text: string, opts: { bold?: boolean; color?: string; size?: number } = {}): TextRun {
  return new TextRun({ text, font: FONT, bold: opts.bold, color: opts.color, size: opts.size });
}

function para(text: string, opts: { bold?: boolean; spacing?: number } = {}): Paragraph {
  return new Paragraph({
    spacing: { after: opts.spacing ?? 120 },
    children: [run(text, { bold: opts.bold })],
  });
}

function labelPara(label: string, value: string): Paragraph {
  return new Paragraph({
    spacing: { after: 120 },
    children: [run(`${label}: `, { bold: true }), run(value)],
  });
}

function heading(text: string, level: (typeof HeadingLevel)["HEADING_1" | "HEADING_2"]): Paragraph {
  return new Paragraph({
    heading: level,
    spacing: { after: 160 },
    children: [run(text, { bold: true, color: HEADER_FILL, size: level === HeadingLevel.HEADING_1 ? 32 : 26 })],
  });
}

function bullet(text: string): Paragraph {
  return new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [run(text)] });
}

function hCell(text: string, width?: number): TableCell {
  return new TableCell({
    shading: { type: ShadingType.CLEAR, fill: HEADER_FILL, color: "auto" },
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    margins: CELL_MARGINS,
    children: [new Paragraph({ children: [run(text, { bold: true, color: "FFFFFF" })] })],
  });
}

function cell(text: string, opts: { bold?: boolean; fill?: string; width?: number } = {}): TableCell {
  return new TableCell({
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill, color: "auto" } : undefined,
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    margins: CELL_MARGINS,
    children: [new Paragraph({ children: [run(text, { bold: opts.bold })] })],
  });
}

function table(rows: TableRow[]): Table {
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: TABLE_BORDERS, rows });
}

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((100 * part) / whole) : 0;
}

/* ---------------- short report data ---------------- */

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

async function computeShort(date: string): Promise<{ rows: ShortRow[]; uploadedToday: number }> {
  const dayStart = dhakaDateTime(date);
  const dayEnd = dhakaDateTime(addDays(date, 1));
  const tomorrow = addDays(date, 1);
  const [sales, calls, visitsTomorrow, expectedConv, followups, uploadedToday] = await Promise.all([
    db.opUser.findMany({
      where: { role: "sales", active: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.opCall.findMany({
      where: { at: { gte: dayStart, lt: dayEnd } },
      select: { byId: true, leadId: true, outcome: true },
    }),
    db.opLead.findMany({
      where: { visitStatus: "planned", visitDate: tomorrow },
      select: { visitHostId: true, ownerId: true },
    }),
    db.opLead.findMany({
      where: { interest: "hot", stage: { in: ["visit_scheduled", "visited", "negotiation"] } },
      select: { ownerId: true },
    }),
    db.opLead.findMany({
      where: { nextFollowUpAt: { lt: dayEnd }, stage: { notIn: FINAL_STAGES } },
      select: { ownerId: true, lastContactAt: true },
    }),
    db.opLead.count({ where: { createdAt: { gte: dayStart, lt: dayEnd } } }),
  ]);

  const rows: ShortRow[] = sales.map((u) => {
    const mine = calls.filter((c) => c.byId === u.id);
    const conducted = new Set(mine.map((c) => c.leadId)).size;
    const answered = new Set(mine.filter((c) => c.outcome === "answered").map((c) => c.leadId)).size;
    const mineFu = followups.filter((f) => f.ownerId === u.id);
    const followDone = mineFu.filter((f) => f.lastContactAt && f.lastContactAt >= dayStart).length;
    return {
      userId: u.id,
      name: u.name,
      conducted,
      answered,
      visitTomorrow: visitsTomorrow.filter((v) => (v.visitHostId ?? v.ownerId) === u.id).length,
      expectedConversion: expectedConv.filter((l) => l.ownerId === u.id).length,
      followDue: mineFu.length,
      followDone,
      followPending: mineFu.length - followDone,
    };
  });
  return { rows, uploadedToday };
}

function shortTable(lang: Lang, rows: ShortRow[]): Table {
  const sum = (k: keyof ShortRow) => rows.reduce((a, r) => a + (r[k] as number), 0);
  const header = new TableRow({
    children: [
      hCell(T(lang, "rep.nameLbl"), 18),
      hCell(`${T(lang, "rep.conducted")} (${T(lang, "rep.answered")})`, 22),
      hCell(T(lang, "rep.visitTomorrow"), 18),
      hCell(T(lang, "rep.expectedConversion"), 16),
      hCell(`${T(lang, "rep.followPrev")} (${T(lang, "rep.due")}/${T(lang, "rep.doneShort")}/${T(lang, "rep.pending")})`, 26),
    ],
  });
  const body = rows.map(
    (r) =>
      new TableRow({
        children: [
          cell(r.name),
          cell(`${N(lang, r.conducted)} (${N(lang, r.answered)})`),
          cell(N(lang, r.visitTomorrow)),
          cell(N(lang, r.expectedConversion)),
          cell(
            `${N(lang, r.followDue)} / ${N(lang, r.followDone)} / ${N(lang, r.followPending)}`
          ),
        ],
      })
  );
  const totalRow = new TableRow({
    children: [
      cell(T(lang, "rep.teamTotalLbl"), { bold: true, fill: TOTAL_FILL }),
      cell(`${N(lang, sum("conducted"))} (${N(lang, sum("answered"))})`, { bold: true, fill: TOTAL_FILL }),
      cell(N(lang, sum("visitTomorrow")), { bold: true, fill: TOTAL_FILL }),
      cell(N(lang, sum("expectedConversion")), { bold: true, fill: TOTAL_FILL }),
      cell(
        `${N(lang, sum("followDue"))} / ${N(lang, sum("followDone"))} / ${N(lang, sum("followPending"))}`,
        { bold: true, fill: TOTAL_FILL }
      ),
    ],
  });
  return table([header, ...body, totalRow]);
}

async function buildShortDocx(date: string, lang: Lang): Promise<Buffer> {
  const { rows, uploadedToday } = await computeShort(date);
  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        children: [
          heading(`${T(lang, "rep.title")} — ${date}`, HeadingLevel.HEADING_1),
          labelPara(T(lang, "rep.dateLbl"), date),
          labelPara(T(lang, "rep.leadsUploaded"), N(lang, uploadedToday)),
          para(""),
          shortTable(lang, rows),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/* ---------------- period report ---------------- */

interface ActionItem {
  text: string;
  ownerId: string | null;
  due: string | null;
  taskId: string | null;
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

async function buildPeriodDocx(from: string, to: string, lang: Lang): Promise<Buffer> {
  const winStart = dhakaDateTime(from);
  const winEnd = dhakaDateTime(addDays(to, 1));

  const [members, tasks, logs, funnelRows, failedTasks, meetings, users, convertedLeads, leadsUploaded] =
    await Promise.all([
      db.opUser.findMany({
        where: { role: "member", active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      db.opTask.findMany({
        where: { date: { gte: from, lte: to } },
        select: {
          title: true,
          assigneeId: true,
          date: true,
          status: true,
          failReason: true,
          failNote: true,
        },
      }),
      db.opDailyLog.findMany({
        where: { date: { gte: from, lte: to } },
        select: { morningLate: true, eveningLate: true },
      }),
      db.opLead.groupBy({ by: ["stage"], _count: { _all: true } }),
      db.opTask.findMany({
        where: { date: { gte: from, lte: to }, status: { in: ["partial", "not_done"] } },
        select: { title: true, assigneeId: true, date: true, failReason: true, failNote: true },
        orderBy: { date: "asc" },
      }),
      db.opMeeting.findMany({
        where: { date: { gte: winStart, lt: winEnd } },
        select: { title: true, date: true, attendees: true, decisions: true, actionItems: true },
        orderBy: { date: "asc" },
      }),
      db.opUser.findMany({ select: { id: true, name: true } }),
      db.opLead.findMany({
        where: { stage: "converted" },
        select: { convertedAt: true },
      }),
      db.opLead.count({ where: { createdAt: { gte: winStart, lt: winEnd } } }),
    ]);

  const nameOf = (id: string | null) => users.find((u) => u.id === id)?.name ?? "—";
  const done = tasks.filter((t) => t.status === "done").length;
  const completionPct = pct(done, tasks.length);
  const onTimeLogs = logs.filter((l) => !l.morningLate && !l.eveningLate).length;
  const onTimePct = pct(onTimeLogs, logs.length);
  const conversions = convertedLeads.filter(
    (l) => l.convertedAt === null || (l.convertedAt >= winStart && l.convertedAt < winEnd)
  ).length;

  const memberRows = members.map((m) => {
    const mine = tasks.filter((t) => t.assigneeId === m.id);
    const mDone = mine.filter((t) => t.status === "done").length;
    const mPartial = mine.filter((t) => t.status === "partial").length;
    const mNotDone = mine.filter((t) => t.status === "not_done").length;
    return {
      name: m.name,
      tasks: mine.length,
      done: mDone,
      partial: mPartial,
      notDone: mNotDone,
      completionPct: pct(mDone, mine.length),
    };
  });
  const topAchievers = memberRows
    .filter((r) => r.tasks > 0)
    .sort((a, b) => b.completionPct - a.completionPct || a.name.localeCompare(b.name))
    .slice(0, 3)
    .map((r) => r.name);

  const children: (Paragraph | Table)[] = [
    heading(T(lang, "rep.docxTitle"), HeadingLevel.HEADING_1),
    labelPara(T(lang, "rep.period"), `${from} — ${to}`),
    labelPara(T(lang, "c.team"), T(lang, "rep.orgName")),
    labelPara(T(lang, "rep.preparedBy"), T(lang, "rep.preparer")),
    labelPara(T(lang, "rep.dateLbl"), dhakaToday()),
    heading(T(lang, "rep.keyPoints"), HeadingLevel.HEADING_2),
    bullet(`${T(lang, "rep.completion")}: ${N(lang, completionPct)}%`),
    bullet(`${T(lang, "rep.onTime")}: ${N(lang, onTimePct)}%`),
    bullet(`${T(lang, "rep.topAchievers")}: ${topAchievers.length ? topAchievers.join(", ") : T(lang, "rep.noneLbl")}`),
    bullet(`${T(lang, "rep.leadsUploaded")}: ${N(lang, leadsUploaded)}`),
    bullet(`${T(lang, "rep.conversions")}: ${N(lang, conversions)}`),
    heading(T(lang, "rep.taskSummary"), HeadingLevel.HEADING_2),
    table([
      new TableRow({
        children: [
          hCell(T(lang, "rep.colMember"), 24),
          hCell(T(lang, "rep.colTasks"), 14),
          hCell(T(lang, "rep.colDone"), 14),
          hCell(T(lang, "rep.colPartial"), 14),
          hCell(T(lang, "rep.colNotDone"), 14),
          hCell(T(lang, "rep.colCompletion"), 20),
        ],
      }),
      ...memberRows.map(
        (r) =>
          new TableRow({
            children: [
              cell(r.name),
              cell(N(lang, r.tasks)),
              cell(N(lang, r.done)),
              cell(N(lang, r.partial)),
              cell(N(lang, r.notDone)),
              cell(`${N(lang, r.completionPct)}%`),
            ],
          })
      ),
    ]),
    para(""),
    heading(T(lang, "rep.failedTasks"), HeadingLevel.HEADING_2),
  ];

  if (failedTasks.length === 0) {
    children.push(para(T(lang, "rep.noFailedTasks")));
  } else {
    children.push(
      table([
        new TableRow({
          children: [
            hCell(T(lang, "rep.colTask"), 28),
            hCell(T(lang, "rep.colAssignee"), 20),
            hCell(T(lang, "rep.dateLbl"), 14),
            hCell(T(lang, "rep.colFailReason"), 20),
            hCell(T(lang, "rep.colFailNote"), 18),
          ],
        }),
        ...failedTasks.map(
          (t) =>
            new TableRow({
              children: [
                cell(t.title),
                cell(nameOf(t.assigneeId)),
                cell(t.date),
                cell(t.failReason ? T(lang, `task.fail_${t.failReason}`) : T(lang, "rep.noneLbl")),
                cell(t.failNote ?? "—"),
              ],
            })
        ),
      ])
    );
  }

  children.push(para(""), heading(T(lang, "rep.funnel"), HeadingLevel.HEADING_2));
  children.push(
    table([
      new TableRow({
        children: [hCell(T(lang, "rep.colStage"), 60), hCell(T(lang, "rep.colCount"), 40)],
      }),
      ...LEAD_STAGES.map(
        (stage) =>
          new TableRow({
            children: [
              cell(T(lang, `lead.stage_${stage}`)),
              cell(N(lang, funnelRows.find((r) => r.stage === stage)?._count._all ?? 0)),
            ],
          })
      ),
    ])
  );

  children.push(para(""), heading(T(lang, "rep.meetingsPeriod"), HeadingLevel.HEADING_2));
  if (meetings.length === 0) {
    children.push(para(T(lang, "rep.noMeetings")));
  } else {
    for (const m of meetings) {
      const attendees = parseJsonArray<string>(m.attendees);
      const actionItems = parseJsonArray<ActionItem>(m.actionItems).filter((a) => !a.taskId);
      children.push(
        para(`${m.title} — ${dhakaDay(m.date)}`, { bold: true }),
        labelPara(T(lang, "rep.attendees"), attendees.length ? attendees.map(nameOf).join(", ") : T(lang, "rep.noneLbl")),
        labelPara(T(lang, "rep.decisions"), m.decisions ?? T(lang, "rep.noneLbl"))
      );
      if (actionItems.length > 0) {
        children.push(para(`${T(lang, "rep.openActionItems")}:`, { bold: true }));
        for (const a of actionItems) {
          const due = a.due ? ` — ${T(lang, "rep.dueDate")}: ${a.due}` : "";
          const owner = a.ownerId ? ` (${nameOf(a.ownerId)})` : "";
          children.push(bullet(`${a.text}${owner}${due}`));
        }
      }
    }
  }

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{ children }],
  });
  return Packer.toBuffer(doc);
}

/* ---------------- route ---------------- */

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const langEnum = z.enum(["en", "bn", "zh"]);
const bodySchema = z.union([
  z.object({ kind: z.literal("short"), date: dateStr, lang: langEnum }),
  z
    .object({ kind: z.literal("period"), from: dateStr, to: dateStr, lang: langEnum })
    .refine((v) => v.from <= v.to && daysBetween(v.to, v.from) <= 366, {
      message: "period must satisfy from <= to and span at most 366 days",
    }),
]);

export async function POST(req: Request) {
  try {
    await requireUser(["admin", "viewer", "ops"]);
    const body = bodySchema.parse(await readJson(req));
    let buf: Buffer;
    let filename: string;
    if (body.kind === "short") {
      buf = await buildShortDocx(body.date, body.lang);
      filename = `opcha-short-${body.date}-${body.lang}.docx`;
    } else {
      buf = await buildPeriodDocx(body.from, body.to, body.lang);
      filename = `opcha-period-${body.from}-${body.to}-${body.lang}.docx`;
    }
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "content-disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    return fail(e);
  }
}
