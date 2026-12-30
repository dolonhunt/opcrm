// OP CHA — import the BD team's tracker workbook export into the CRM
// database. Idempotent UPSERT by phone: existing leads get refreshed
// (stage/owner/follow-up), new ones are added. Run after opcha-seed:
//   bun scripts/import-bd-tracker.ts
//
// Source: scripts/tracker-data/online-leads.json ("Leads from Online" tab,
// extracted by scripts/extract_tracker_json.py — NOT committed: it holds
// customer PII). The mapping lives in src/lib/opcha/tracker-map.ts, shared
// with the admin bootstrap endpoint.
import { PrismaClient } from "@prisma/client";
import { buildNameIndex, mapTrackerRow, type TrackerRow } from "../src/lib/opcha/tracker-map";
import { readFileSync } from "node:fs";

const db = new PrismaClient();

const rows = JSON.parse(
  readFileSync(new URL("./tracker-data/online-leads.json", import.meta.url), "utf-8")
) as TrackerRow[];

async function main() {
  const admin = await db.opUser.findFirst({ where: { role: "admin" } });
  const users = await db.opUser.findMany({ where: { active: true }, select: { id: true, name: true } });
  const nameIndex = buildNameIndex(users);
  const report = { created: 0, updated: 0, invalid: 0, unassigned: 0 };

  for (const r of rows) {
    const mapped = mapTrackerRow(r, { adminId: admin?.id ?? null, nameIndex });
    if (!mapped) {
      report.invalid += 1;
      continue;
    }
    if (!mapped.data.ownerId) report.unassigned += 1;
    const existing = await db.opLead.findUnique({ where: { id: mapped.id } });
    if (existing) {
      await db.opLead.update({ where: { id: mapped.id }, data: mapped.data });
      report.updated += 1;
    } else {
      await db.opLead.create({
        data: { ...mapped.data, id: mapped.id, createdAt: mapped.createdAt },
      });
      report.created += 1;
    }
  }

  console.log("import done:", report);
  console.log("total leads:", await db.opLead.count());
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
