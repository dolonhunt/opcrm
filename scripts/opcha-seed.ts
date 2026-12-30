// OP CHA — seed the two-team login accounts (idempotent upserts by email).
// Roles: admin = operation lead, sales = salespeople from the BD tracker.
// Run: bun scripts/opcha-seed.ts
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/opcha/hash";

const db = new PrismaClient();
const PW = hashPassword("opcha2026");

const TEAM: [name: string, email: string, role: string][] = [
  ["Hasnain Islam Dolon", "hasnain@opcha.com", "admin"], // operation lead
  ["Rimi Akter", "rimi@opcha.com", "sales"],
  ["Mehedi Hasan", "mehedi@opcha.com", "sales"],
  ["Aysha Siddika", "aysha@opcha.com", "sales"],
  ["Jahid Hasan", "jahid@opcha.com", "sales"],
  ["Hasan Mahmud", "hasan@opcha.com", "sales"],
  ["Afrin Sultana", "afrin@opcha.com", "sales"],
];

async function main() {
  for (const [name, email, role] of TEAM) {
    const existing = await db.opUser.findUnique({ where: { email } });
    if (existing) {
      await db.opUser.update({
        where: { id: existing.id },
        data: { name, role, active: true },
      });
      console.log("updated", email, role);
    } else {
      await db.opUser.create({
        data: { name, email, role, lang: "en", team: "bd", active: true, passwordHash: PW },
      });
      console.log("created", email, role);
    }
  }
  console.log(
    "users:",
    await db.opUser.count(),
    "leads:",
    await db.opLead.count()
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
