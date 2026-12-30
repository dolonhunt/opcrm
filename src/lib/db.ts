import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Resolve the database URL for the current environment.
 *
 * Production (Vercel + Neon Postgres): DATABASE_URL comes from the Neon
 * integration (pooled). Some Vercel integrations expose POSTGRES_URL /
 * POSTGRES_PRISMA_URL instead, so fall back to those when DATABASE_URL is
 * not a Postgres URL. Local dev continues to use .env.
 */
function resolveDatabaseUrl(): string {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  for (const candidate of candidates) {
    if (candidate && /^(postgresql|postgres):\/\//.test(candidate)) {
      if (!process.env.DATABASE_URL_UNPOOLED) {
        process.env.DATABASE_URL_UNPOOLED =
          process.env.POSTGRES_URL_NON_POOLING ?? candidate;
      }
      return candidate;
    }
  }
  return process.env.DATABASE_URL ?? "";
}

process.env.DATABASE_URL = resolveDatabaseUrl();

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "production" ? ["error"] : ["query"],
  })

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db

/* ---------- runtime schema guard (additive, idempotent) ----------
 * The deployed Neon database was created by an earlier build. The
 * leads-only build adds OpLead wasted-* columns; ALTER TABLE ... ADD
 * COLUMN IF NOT EXISTS makes every cold start converge the schema without
 * a migration step. Guarded by a per-instance promise so each serverless
 * instance runs it at most once. */
const schemaGlobal = globalThis as unknown as {
  __opchaSchemaReady?: Promise<void>
}

async function runEnsureSchema(): Promise<void> {
  const DDL = [
    `ALTER TABLE "OpLead" ADD COLUMN IF NOT EXISTS "wasted" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "OpLead" ADD COLUMN IF NOT EXISTS "wastedReason" TEXT`,
    `ALTER TABLE "OpLead" ADD COLUMN IF NOT EXISTS "wastedById" TEXT`,
    `ALTER TABLE "OpLead" ADD COLUMN IF NOT EXISTS "wastedAt" TIMESTAMP(3)`,
    `ALTER TABLE "OpLead" ADD COLUMN IF NOT EXISTS "wastedReview" TEXT`,
    `CREATE INDEX IF NOT EXISTS "OpLead_wasted_wastedReview_idx" ON "OpLead" ("wasted", "wastedReview")`,
  ]
  for (const sql of DDL) {
    try {
      await db.$executeRawUnsafe(sql)
    } catch (e) {
      console.error("[opcha] ensureSchema:", e)
    }
  }
}

/** Awaits the additive schema guard (no-op after the first call). */
export function ensureSchema(): Promise<void> {
  if (!schemaGlobal.__opchaSchemaReady) {
    schemaGlobal.__opchaSchemaReady = runEnsureSchema()
  }
  return schemaGlobal.__opchaSchemaReady
}
