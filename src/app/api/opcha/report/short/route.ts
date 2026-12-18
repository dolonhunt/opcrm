// OP CHA — short management report (spec §8). GET /api/opcha/report/short
//   ?date=YYYY-MM-DD&lang=en|bn|zh  (roles: admin / viewer / ops)
// Returns per-salesperson rows + totals + a WhatsApp-ready text whose labels
// come from the report label dictionary (i18n/reports.ts), formatted exactly
// like the spec §8 sample. Day window is [dhakaDateTime(date), +1d) in +06:00.
import { db } from "@/lib/db";
import { ApiError, fail, ok } from "@/lib/opcha/http";
import { requireUser } from "@/lib/opcha/auth";
import { addDays, dhakaDateTime, dhakaToday, isValidDateStr } from "@/lib/opcha/time";
import { FINAL_STAGES } from "@/lib/opcha/types";
import type { Lang } from "@/lib/opcha/i18n/core";
import { reportsI18n } from "@/lib/opcha/i18n/reports";

const LOCALE: Record<Lang, string> = { en: "en-GB", bn: "bn-BD", zh: "zh-CN" };

function T(lang: Lang, key: string): string {
  return reportsI18n[lang][key] ?? reportsI18n.en[key] ?? key;
}

function N(lang: Lang, n: number): string {
  try {
    return new Intl.NumberFormat(LOCALE[lang]).format(n);
  } catch {
    return String(n);
  }
}

export async function GET(req: Request) {
  try {
    await requireUser(["admin", "viewer", "ops"]);
    const url = new URL(req.url);
    const date = url.searchParams.get("date") ?? dhakaToday();
    if (!isValidDateStr(date)) throw new ApiError(400, "invalid_date");
    const langParam = url.searchParams.get("lang") ?? "en";
    if (langParam !== "en" && langParam !== "bn" && langParam !== "zh") {
      throw new ApiError(400, "invalid_lang");
    }
    const lang = langParam;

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

    const rows = sales.map((u) => {
      const mine = calls.filter((c) => c.byId === u.id);
      const conducted = new Set(mine.map((c) => c.leadId)).size;
      const answered = new Set(mine.filter((c) => c.outcome === "answered").map((c) => c.leadId)).size;
      const visitTomorrowCount = visitsTomorrow.filter((v) => (v.visitHostId ?? v.ownerId) === u.id).length;
      const expectedConversion = expectedConv.filter((l) => l.ownerId === u.id).length;
      const mineFu = followups.filter((f) => f.ownerId === u.id);
      const followDone = mineFu.filter((f) => f.lastContactAt && f.lastContactAt >= dayStart).length;
      return {
        userId: u.id,
        name: u.name,
        conducted,
        answered,
        visitTomorrow: visitTomorrowCount,
        expectedConversion,
        followDue: mineFu.length,
        followDone,
        followPending: mineFu.length - followDone,
      };
    });

    const totals = {
      userId: "",
      name: "",
      conducted: rows.reduce((a, r) => a + r.conducted, 0),
      answered: rows.reduce((a, r) => a + r.answered, 0),
      visitTomorrow: rows.reduce((a, r) => a + r.visitTomorrow, 0),
      expectedConversion: rows.reduce((a, r) => a + r.expectedConversion, 0),
      followDue: rows.reduce((a, r) => a + r.followDue, 0),
      followDone: rows.reduce((a, r) => a + r.followDone, 0),
      followPending: rows.reduce((a, r) => a + r.followPending, 0),
    };

    const segments = (r: typeof rows[number]) =>
      `${T(lang, "rep.conducted")}: ${N(lang, r.conducted)} ` +
      `(${T(lang, "rep.answered")}: ${N(lang, r.answered)}) | ` +
      `${T(lang, "rep.visitTomorrow")}: ${N(lang, r.visitTomorrow)} | ` +
      `${T(lang, "rep.expectedConversion")}: ${N(lang, r.expectedConversion)} | ` +
      `${T(lang, "rep.followPrev")}: ${N(lang, r.followDue)} ${T(lang, "rep.due")} / ` +
      `${N(lang, r.followDone)} ${T(lang, "rep.doneShort")} / ` +
      `${N(lang, r.followPending)} ${T(lang, "rep.pending")}`;

    const text = [
      `${T(lang, "rep.title")} - ${date}`,
      `${T(lang, "rep.leadsUploaded")}: ${N(lang, uploadedToday)}`,
      ...rows.map((r) => `${T(lang, "rep.nameLbl")}: ${r.name} | ${segments(r)}`),
      `------ ${T(lang, "rep.teamTotalLbl")}: ${segments(totals)}`,
    ].join("\n");

    return ok({
      date,
      header: { uploadedToday },
      rows,
      totals,
      text,
    });
  } catch (e) {
    return fail(e);
  }
}
