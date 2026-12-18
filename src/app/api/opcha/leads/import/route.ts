// OP CHA module 2-b — POST /api/opcha/leads/import: ops/admin bulk lead
// import (spec §11 importLeads). Phones are normalised to +8801XXXXXXXXX;
// the phoneNorm IS the lead id, so duplicate protection is the PK itself.
// Rows with bad phones or duplicated phones inside the same file are
// reported back in invalidRows; existing DB leads are skipped and counted.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { fail, ok, readJson } from "@/lib/opcha/http";
import { normPhone } from "@/lib/opcha/phone";
import { z } from "zod";

const Row = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(40),
  source: z.string().trim().max(60).optional(),
  note: z.string().trim().max(500).optional(),
  // Richer lead fields (Meta Instant Form export / our master sheet):
  budget: z.string().trim().max(60).optional(),
  preferredArea: z.string().trim().max(120).optional(),
  email: z.string().trim().max(120).optional(),
  shop: z.string().trim().max(80).optional(),
  // Legacy tracker sheet columns (Cha_Town_BD_Team_Lead_Tracker):
  status: z.string().trim().max(40).optional(), // New | Follow-up | Not visited | Visited | Closed
  occupation: z.string().trim().max(80).optional(),
  assignedName: z.string().trim().max(80).optional(),
});

const Body = z.object({
  rows: z.array(Row).min(1).max(200),
});

interface InvalidRow {
  row: number;
  name: string;
  phone: string;
  reason: "invalid_phone" | "dup_in_file";
}

function buildNote(r: {
  note?: string;
  budget?: string;
  preferredArea?: string;
  email?: string;
}): string | null {
  const parts = [r.note?.trim(), r.budget ? `Budget: ${r.budget}` : "", r.preferredArea ? `Area: ${r.preferredArea}` : "", r.email ? `Email: ${r.email}` : ""].filter(Boolean);
  const joined = parts.join(" | ");
  return joined ? joined.slice(0, 500) : null;
}

function interestFromShop(shop?: string): string | null {
  const s = (shop || "").toLowerCase();
  if (s.includes("own")) return "hot";
  if (s.includes("rent")) return "warm";
  return null;
}

/** Legacy tracker "Status" → CRM stage + contacted/visit flags. */
function stageFromSheetStatus(status?: string): { stage: string; contacted: boolean; visitStatus: string | null; converted: string | null } {
  const s = (status || "").trim().toLowerCase();
  if (s === "visited") return { stage: "visited", contacted: true, visitStatus: "done", converted: null };
  if (s === "follow-up" || s === "follow up") return { stage: "contacted", contacted: true, visitStatus: null, converted: null };
  if (s === "not visited") return { stage: "contacted", contacted: true, visitStatus: null, converted: null };
  if (s === "closed") return { stage: "lost", contacted: true, visitStatus: null, converted: "no" };
  return { stage: "new", contacted: false, visitStatus: null, converted: null };
}

export async function POST(req: Request) {
  try {
    const me = await requireUser(["admin"]); // boss-only upload (simplified model)
    const body = Body.parse(await readJson(req));

    const invalidRows: InvalidRow[] = [];
    const valid: {
      name: string;
      phoneNorm: string;
      source: string | undefined;
      note: string | null;
      budget: string | null;
      preferredArea: string | null;
      interest: string | null;
      stage: string;
      contacted: boolean;
      visitStatus: string | null;
      converted: string | null;
    }[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < body.rows.length; i++) {
      const r = body.rows[i];
      const phoneNorm = normPhone(r.phone);
      if (!phoneNorm) {
        invalidRows.push({ row: i, name: r.name, phone: r.phone, reason: "invalid_phone" });
        continue;
      }
      if (seen.has(phoneNorm)) {
        invalidRows.push({ row: i, name: r.name, phone: r.phone, reason: "dup_in_file" });
        continue;
      }
      seen.add(phoneNorm);
      const mapped = stageFromSheetStatus(r.status);
      valid.push({
        name: r.name,
        phoneNorm,
        source: r.source,
        note: buildNote({
          ...r,
          note: [r.note, r.occupation ? `Occupation: ${r.occupation.trim()}` : "", r.assignedName ? `Sheet assigned: ${r.assignedName.trim()}` : ""].filter(Boolean).join(" | ") || undefined,
        }),
        budget: r.budget?.trim() ? r.budget.trim().slice(0, 60) : null,
        preferredArea: r.preferredArea?.trim() ? r.preferredArea.trim().slice(0, 120) : null,
        interest: interestFromShop(r.shop),
        stage: mapped.stage,
        contacted: mapped.contacted,
        visitStatus: mapped.visitStatus,
        converted: mapped.converted,
      });
    }

    const existing = valid.length
      ? await db.opLead.findMany({
          where: { id: { in: valid.map((v) => v.phoneNorm) } },
          select: { id: true },
        })
      : [];
    const existingSet = new Set(existing.map((e) => e.id));

    const batchId = crypto.randomUUID();
    let created = 0;
    let duplicates = 0;
    for (const v of valid) {
      if (existingSet.has(v.phoneNorm)) {
        duplicates++;
        continue;
      }
      try {
        await db.opLead.create({
          data: {
            id: v.phoneNorm,
            phone: "0" + v.phoneNorm.slice(4), // local display form 0XXXXXXXXXX
            name: v.name,
            source: v.source && v.source.length > 0 ? v.source : "upload",
            note: v.note,
            budget: v.budget,
            preferredArea: v.preferredArea,
            interest: v.interest,
            stage: v.stage,
            contacted: v.contacted,
            visitStatus: v.visitStatus,
            converted: v.converted,
            uploadBatchId: batchId,
            uploadedById: me.id,
          },
        });
        created++;
      } catch (e) {
        // P2002 = unique violation: a concurrent import created it first.
        if (typeof (e as { code?: string }).code === "string" && (e as { code: string }).code === "P2002") {
          duplicates++;
          continue;
        }
        throw e;
      }
    }

    return ok({
      created,
      duplicates,
      dupInFile: invalidRows.filter((r) => r.reason === "dup_in_file").length,
      invalid: invalidRows.filter((r) => r.reason === "invalid_phone").length,
      invalidRows,
    });
  } catch (e) {
    return fail(e);
  }
}
