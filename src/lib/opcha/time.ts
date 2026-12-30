// OP CHA — Asia/Dhaka wall-clock helpers. The business runs in +06:00 with no
// DST; "working day" fields are plain YYYY-MM-DD strings computed in Dhaka
// so they never shift with server/host timezones.
export const DHAKA_TZ = "Asia/Dhaka";

/** Current Dhaka date as YYYY-MM-DD. */
export function dhakaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DHAKA_TZ }).format(new Date());
}

/** Current Dhaka time as minutes since local midnight (0..1439). */
export function dhakaMinutes(): number {
  const hm = new Intl.DateTimeFormat("en-GB", {
    timeZone: DHAKA_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/** Late cutoffs (spec §5/§16, configurable). */
export const MORNING_CUTOFF_MIN = 10 * 60 + 30; // 10:30
export const EVENING_CUTOFF_MIN = 19 * 60 + 30; // 19:30

/** Add days to a YYYY-MM-DD string (UTC arithmetic, DST-safe). */
export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Difference a - b in whole days. */
export function daysBetween(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  return Math.round((da - db) / 86400000);
}

/** Build a Dhaka date-time from a YYYY-MM-DD + HH:mm (default 00:00). */
export function dhakaDateTime(dateStr: string, timeStr = "00:00"): Date {
  // Dhaka is UTC+6 with no DST, so a fixed offset is exact.
  const safe = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : "00:00";
  return new Date(`${dateStr}T${safe}:00+06:00`);
}

export function isValidDateStr(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}
