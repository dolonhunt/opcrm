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
