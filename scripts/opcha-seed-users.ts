// OP CHA — SAFE users-only seed: creates the demo login accounts ONLY when
// the OpUser table is completely empty. Never deletes or overwrites data,
// so it is safe to run against any database (run once after `prisma db push`).
// Usage: bunx bun scripts/opcha-seed-users.ts   (or: npx tsx scripts/opcha-seed-users.ts)
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/opcha/hash";

const db = new PrismaClient();

const TEAM: [name: string, email: string, role: string, lang: string, team: string, phone: string][] = [
  ["Hasnain Dolon", "hasnain@opcha.com", "admin", "en", "management", "+8801711000001"],
  ["Ruhul Amin", "ruhul@opcha.com", "ops", "en", "ops", "+8801711000002"],
  ["Jahid Hasan", "jahid@opcha.com", "sales", "bn", "sales-a", "+8801711000003"],
  ["Rimi Akter", "rimi@opcha.com", "sales", "bn", "sales-a", "+8801711000004"],
  ["Afrin Sultana", "afrin@opcha.com", "sales", "bn", "sales-b", "+8801711000005"],
  ["Mehedi Hasan", "mehedi@opcha.com", "sales", "bn", "sales-b", "+8801711000006"],
  ["Jahanara Begum", "jahanara@opcha.com", "member", "bn", "office", "+8801711000007"],
  ["Mahmud Khan", "mahmud@opcha.com", "viewer", "en", "management", "+8801711000008"],
];
const PASSWORD = "opcha2026"; // demo password — change after first login

async function main() {
  const existing = await db.opUser.count();
  if (existing > 0) {
    console.log(`Users table already has ${existing} user(s) — leaving them untouched.`);
    return;
  }
  const pw = hashPassword(PASSWORD);
  for (const [name, email, role, lang, team, phone] of TEAM) {
    await db.opUser.create({
      data: { name, email, role, lang, team, phone, passwordHash: pw, active: true },
    });
  }
  console.log(`Seeded ${TEAM.length} demo users (password: ${PASSWORD}).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
