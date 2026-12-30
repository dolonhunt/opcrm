// OP CHA — POST /api/opcha/public/lead: the PUBLIC online lead form endpoint
// (no auth — replaces the Google Form that used to feed the BD team's
// "Leads from Online" sheet). Submissions land in the same OpLead pipeline
// the sales team works in, with source "online_form".
//
// Guardrails:
//  - zod validation: name 2-80 chars, phone must normalise to +8801XXXXXXXXX,
//    location/occupation <= 80 chars each (no free message — keeps the spam
//    surface small; the sales conversation happens on the call)
//  - honeypot: the "company" field must stay empty (bots fill it)
//  - in-memory per-IP rate limit: 10 submissions / hour / IP, plus a global burst cap
//  - dedupe: the phoneNorm IS the lead id — existing leads are reported as
//    "already registered" without leaking any lead data (200 duplicate:true)
import { db, ensureSchema } from "@/lib/db";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { normPhone } from "@/lib/opcha/phone";
import { z } from "zod";

const Body = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(6).max(40),
  location: z.string().trim().max(80).optional(),
  occupation: z.string().trim().max(80).optional(),
  company: z.string().max(0).optional(), // honeypot — must be empty
});

const WINDOW_MS = 3600_000;
const PER_IP_LIMIT = 10;
const GLOBAL_BURST = 300;
const hits = new Map<string, number[]>();
let globalHits: number[] = [];

function rateLimited(ip: string): boolean {
  const now = Date.now();
  // prune global window
  globalHits = globalHits.filter((t) => now - t < WINDOW_MS);
  const ipHits = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (ipHits.length >= PER_IP_LIMIT || globalHits.length >= GLOBAL_BURST) {
    hits.set(ip, ipHits);
    return true;
  }
  ipHits.push(now);
  globalHits.push(now);
  hits.set(ip, ipHits);
  if (hits.size > 5000) hits.clear(); // memory guard for rotating IPs
  return false;
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

export async function POST(req: Request) {
  try { await ensureSchema(); } catch {}
  try {
    if (rateLimited(clientIp(req))) throw new ApiError(429, "rate_limited");
    const body = Body.parse(await readJson(req));

    const phoneNorm = normPhone(body.phone);
    if (!phoneNorm) throw new ApiError(422, "invalid_phone");

    const existing = await db.opLead.findUnique({ where: { id: phoneNorm } });
    if (existing) return ok({ duplicate: true, phone: existing.phone });

    const location = body.location?.length ? body.location : null;
    const occupation = body.occupation?.length ? body.occupation : null;
    const noteBits: string[] = [];
    if (location) noteBits.push(`Location: ${location}`);
    if (occupation) noteBits.push(`Occupation: ${occupation}`);
    noteBits.push("From public online form");

    const lead = await db.opLead.create({
      data: {
        id: phoneNorm,
        phone: "0" + phoneNorm.slice(4), // local display form 0XXXXXXXXX
        name: body.name,
        source: "online_form",
        stage: "new",
        note: noteBits.join(" · "),
        preferredArea: location,
        uploadBatchId: "public-form",
      },
    });

    await db.opAuditLog.create({
      data: { entity: "lead", entityId: lead.id, action: "public_form_submit", byId: null },
    });

    return ok({ duplicate: false, phone: lead.phone });
  } catch (e) {
    return fail(e);
  }
}
