// OP CHA — shared mapping of the BD team's "Leads from Online" tracker rows
// into OpLead data. Used by scripts/import-bd-tracker.ts (local) and by the
// admin-only bootstrap endpoint (production data load without shipping PII
// inside the repo).
import { normPhone } from "./phone";

export interface TrackerRow {
  date?: string | null;
  name?: string | null;
  phone?: string | null;
  source?: string | null;
  occupation?: string | null;
  location?: string | null;
  remarks?: string | null;
  status?: string | null;
  assignedTo?: string | null;
  rejectionReason?: string | null;
  clientHandling?: string | null;
  assignedComment?: string | null;
  clientComment?: string | null;
  nextFollowUpDate?: string | null;
  followUpAlert?: string | null;
  category?: string | null;
}

/** Sheet date → YYYY-MM-DD. The sheet is D/M/Y; Excel often re-read a typed
 * D/M/Y as M/D and stored a datetime — detect and swap back. */
export function parseSheetDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T]/);
  if (m) {
    const y = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const swapped = day >= 1 && day <= 12 && month >= 1 && month <= 12;
    return swapped ? validYMD(y, day, month) : validYMD(y, month, day);
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return validYMD(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    return validYMD(y, mo, d);
  }
  return null;
}

function validYMD(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const str = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (Number.isNaN(new Date(`${str}T00:00:00Z`).getTime())) return null;
  return str;
}

function dhakaNoon(dateStr: string): Date {
  return new Date(`${dateStr}T12:00:00+06:00`);
}

const LOST_REASON_MAP: Record<string, string> = {
  "investment too large": "Investment too large",
  "fill the from by mistake": "Filled form by mistake",
  "not interest": "Not interested",
  "unsatisfactory site": "Unsatisfactory site",
  "fear of not making money": "Fear of not making money",
  "joint venture": "Wanted joint venture",
};

function lostReasonOf(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const k = raw.toLowerCase().replace(/\s+/g, " ").trim();
  if (LOST_REASON_MAP[k]) return LOST_REASON_MAP[k];
  if (k.includes("mistake")) return "Filled form by mistake";
  if (k.includes("not interest")) return "Not interested";
  if (k.includes("invest")) return "Investment too large";
  return raw.trim();
}

export function trackerStageOf(status: string | null | undefined): string {
  const s = (status ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  switch (s) {
    case "new":
    case "":
      return "new";
    case "closed":
      return "lost";
    case "visited":
      return "visited";
    case "invited":
      return "interested";
    default:
      // follow-up / following-up / not visited → a contacted lead
      return "contacted";
  }
}

export function trackerSourceOf(raw: string | null | undefined): string {
  const s = (raw ?? "").toLowerCase();
  if (!s) return "sheet";
  if (s.includes("hotline")) return "hotline";
  if (s.includes("social")) return "social_media";
  if (s.includes("fecebook") || s.includes("facebook") || s.includes("fb")) return "facebook";
  if (s.includes("what")) return "whatsapp";
  if (s.includes("instagram")) return "instagram";
  if (s.includes("tiktok")) return "tiktok";
  if (s.includes("person")) return "personal";
  if (s.includes("online")) return "online";
  if (s.includes("refer")) return "referral";
  return "other";
}

function trackerInterestOf(category: string | null | undefined): string | null {
  const c = (category ?? "").toLowerCase().trim();
  if (c === "a" || c.includes("better than a")) return "hot";
  if (c.includes("better than b")) return "hot";
  if (c === "b") return "warm";
  if (c === "c") return "cold";
  return null;
}

function outcomeFrom(text: string): string | null {
  const t = text.toLowerCase();
  if (!t) return null;
  if (t.includes("wrong number")) return "wrong";
  if (t.includes("switched off") || t.includes("number off") || t.includes("number is off")) return "off";
  if (t.includes("busy") || t.includes("rinning") || t.includes("ringing")) return "busy";
  if (
    t.includes("don't pick") || t.includes("dont pick") || t.includes("didn't pick") ||
    t.includes("didnt pickup") || t.includes("didn't pickup") || t.includes("not pick") ||
    t.includes("dont pick") || t.includes("no pickup") || t.includes("don’t pick")
  ) {
    return "no_answer";
  }
  if (t.includes("call later") || t.includes("call me later")) return "callback";
  if (
    t.includes("i call") || t.includes("i talk") || t.includes("talked") || t.includes("whatsapp") ||
    t.includes("invite") || t.includes("provide") || t.includes("discuss") || t.includes("call him") ||
    t.includes("call her") || t.includes("followed") || t.includes("i follow") || t.includes("visit")
  ) {
    return "answered";
  }
  return null;
}

function attemptsFrom(text: string): number {
  const t = text.toLowerCase();
  const m = t.match(/(?:call|call him|call her)\s*(\d)\s*(?:times|time|timws)/) ?? t.match(/(\d)\s*times/);
  if (m) return Math.min(9, Number(m[1]));
  return t ? 1 : 0;
}

/** Resolve "Assigned To" sheet names (rimi/mehedi/aysha/jahid/hasan/afrin…)
 * to OpUser ids via a name index built by the caller. */
export type NameIndex = Map<string, string>;

export function buildNameIndex(users: { id: string; name: string }[]): NameIndex {
  const idx = new Map<string, string>();
  for (const u of users) {
    idx.set(u.name.toLowerCase(), u.id);
    idx.set(u.name.split(" ")[0].toLowerCase(), u.id);
  }
  return idx;
}

export function resolveUserBySheetName(raw: string | null | undefined, idx: NameIndex): string | null {
  const k = (raw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!k) return null;
  if (idx.has(k)) return idx.get(k)!;
  const first = k.split(" ")[0];
  if (idx.has(first)) return idx.get(first)!;
  if (k.startsWith("jah")) return idx.get("jahid") ?? null;
  if (k.startsWith("has")) return idx.get("hasan") ?? null;
  return null;
}

/** Map one tracker row → { id, data (Prisma upsert payload), createdAt }. */
export function mapTrackerRow(r: TrackerRow, opts: { adminId: string | null; nameIndex: NameIndex }) {
  const name = (r.name ?? "").trim();
  const phoneRaw = (r.phone ?? "").trim();
  const id = normPhone(phoneRaw);
  if (!id || !name) return null;

  const stage = trackerStageOf(r.status);
  const owner = resolveUserBySheetName(r.assignedTo, opts.nameIndex);
  const handling = [r.clientHandling, r.assignedComment, r.clientComment]
    .filter((x) => x && x.trim())
    .join(" | ");
  const outcome = outcomeFrom(handling);
  const contacted = stage !== "new" || Boolean(handling);
  const interest = contacted ? trackerInterestOf(r.category) : null;
  const collected = parseSheetDate(r.date);
  const followUp = parseSheetDate(r.nextFollowUpDate);
  const noteParts = [
    r.occupation && r.occupation !== "N/A" ? `Occupation: ${r.occupation}` : null,
    r.clientComment ? `Client: ${r.clientComment}` : null,
    r.remarks ? `OP: ${r.remarks}` : null,
  ].filter(Boolean);

  return {
    id,
    data: {
      name,
      phone: phoneRaw.startsWith("+") ? phoneRaw : `0${id.slice(4)}`,
      source: trackerSourceOf(r.source),
      note: noteParts.join(" · ") || null,
      uploadBatchId: "tracker-2026-12",
      uploadedById: opts.adminId,
      stage,
      contacted,
      firstContactById: contacted ? owner ?? null : null,
      ownerId: owner ?? null,
      collaborators: "[]",
      lastCallOutcome: contacted ? outcome : null,
      attempts: contacted ? Math.max(1, attemptsFrom(handling)) : 0,
      lastContactAt: contacted ? (collected ? dhakaNoon(collected) : new Date()) : null,
      nextFollowUpAt:
        stage === "lost" || stage === "converted" || !followUp ? null : dhakaNoon(followUp),
      interest,
      budget: null,
      preferredArea: r.location && r.location !== "N/A" ? r.location.trim() : null,
      lostReason: stage === "lost" ? lostReasonOf(r.rejectionReason ?? null) ?? "Closed" : null,
    },
    createdAt: collected ? dhakaNoon(collected) : new Date(),
  };
}
