// OP CHA — POST /api/opcha/admin/bootstrap: one-shot production data load
// for the operation lead. Admin session required. Keeps customer PII out of
// the public repo: the tracker rows are POSTed at runtime, never committed.
//   body.users          [{name, email, role(admin|sales), password, lang?}]
//   body.deactivate      [email] old demo accounts to switch off
//   body.trackerRows     [TrackerRow] "Leads from Online" sheet rows
// Idempotent: users upsert by email; leads upsert by phoneNorm.
import { db } from "@/lib/db";
import { requireUser } from "@/lib/opcha/auth";
import { hashPassword } from "@/lib/opcha/hash";
import { ApiError, fail, ok, readJson } from "@/lib/opcha/http";
import { buildNameIndex, mapTrackerRow, type TrackerRow } from "@/lib/opcha/tracker-map";
import { z } from "zod";

const Body = z.object({
  users: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().toLowerCase().email(),
        role: z.enum(["admin", "sales"]),
        password: z.string().min(8).max(72),
        lang: z.enum(["en", "bn", "zh"]).optional(),
      })
    )
    .max(50)
    .optional(),
  deactivate: z.array(z.string().trim().toLowerCase().email()).max(100).optional(),
  trackerRows: z.array(z.object({}).passthrough()).max(2000).optional(),
});

export async function POST(req: Request) {
  try {
    const me = await requireUser(["admin"]);
    const body = Body.parse(await readJson(req));
    const report = { usersUpserted: 0, deactivated: 0, leadsCreated: 0, leadsUpdated: 0, invalid: 0 };

    /* users */
    for (const u of body.users ?? []) {
      const existing = await db.opUser.findUnique({ where: { email: u.email } });
      if (existing) {
        await db.opUser.update({
          where: { id: existing.id },
          data: { name: u.name, role: u.role, active: true, passwordHash: hashPassword(u.password) },
        });
      } else {
        await db.opUser.create({
          data: {
            name: u.name,
            email: u.email,
            role: u.role,
            lang: u.lang ?? "en",
            team: "bd",
            active: true,
            passwordHash: hashPassword(u.password),
          },
        });
      }
      report.usersUpserted += 1;
    }

    /* deactivate old demo users (never the caller) */
    for (const email of body.deactivate ?? []) {
      if (email === me.email) continue;
      const u = await db.opUser.findUnique({ where: { email } });
      if (u && u.active && u.role !== "admin") {
        await db.opUser.update({ where: { id: u.id }, data: { active: false } });
        report.deactivated += 1;
      }
    }

    /* tracker rows -> lead upserts */
    if (body.trackerRows?.length) {
      const users = await db.opUser.findMany({ where: { active: true }, select: { id: true, name: true } });
      const nameIndex = buildNameIndex(users);
      for (const raw of body.trackerRows as TrackerRow[]) {
        const mapped = mapTrackerRow(raw, { adminId: me.id, nameIndex });
        if (!mapped) {
          report.invalid += 1;
          continue;
        }
        const existing = await db.opLead.findUnique({ where: { id: mapped.id } });
        if (existing) {
          await db.opLead.update({ where: { id: mapped.id }, data: mapped.data });
          report.leadsUpdated += 1;
        } else {
          await db.opLead.create({
            data: { ...mapped.data, id: mapped.id, createdAt: mapped.createdAt },
          });
          report.leadsCreated += 1;
        }
      }
    }

    return ok({ ...report, totalLeads: await db.opLead.count() });
  } catch (e) {
    return fail(e);
  }
}
