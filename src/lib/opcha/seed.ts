// OP CHA — bootstrap seed: on a fresh database (Vercel deploy, new SQLite
// file) the login accounts would not exist and nobody could sign in. The
// first auth request lazily creates the two-team demo roster (idempotent,
// upsert-by-email). Change these passwords from the Profile screen before
// real use, or run scripts/opcha-seed.ts locally to manage the roster.
import { db } from "@/lib/db";
import { hashPassword } from "./hash";

const DEMO_PASSWORD = "opcha2026";

const TEAM: [name: string, email: string, role: string][] = [
  ["Hasnain Islam Dolon", "hasnain@opcha.com", "admin"], // operation lead
  ["Rimi Akter", "rimi@opcha.com", "sales"],
  ["Mehedi Hasan", "mehedi@opcha.com", "sales"],
  ["Aysha Siddika", "aysha@opcha.com", "sales"],
  ["Jahid Hasan", "jahid@opcha.com", "sales"],
  ["Hasan Mahmud", "hasan@opcha.com", "sales"],
  ["Afrin Sultana", "afrin@opcha.com", "sales"],
];

let ran: Promise<void> | null = null;

async function seed(): Promise<void> {
  const count = await db.opUser.count();
  if (count > 0) return; // already has a roster — do nothing
  const passwordHash = hashPassword(DEMO_PASSWORD);
  for (const [name, email, role] of TEAM) {
    await db.opUser.upsert({
      where: { email },
      update: { name, role, active: true },
      create: { name, email, role, lang: "en", team: "bd", active: true, passwordHash },
    });
  }
}

/** Seed once per server instance (never throws into the request path). */
export async function ensureOpSeed(): Promise<void> {
  if (!ran) {
    ran = seed().catch((e) => {
      console.error("[opcha] seed failed:", e);
    });
  }
  await ran;
}
