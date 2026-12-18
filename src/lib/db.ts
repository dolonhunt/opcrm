import { PrismaClient } from "@prisma/client";
import { copyFileSync, existsSync } from "fs";
import path from "path";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Resolve the SQLite database URL for the current environment.
 *
 * Local dev : DATABASE_URL from .env (file:../db/opcha.db, relative to prisma/).
 * Vercel    : the serverless filesystem is read-only except /tmp — hydrate a
 *             writable copy of the bundled seed db (db/opcha.db, shipped via
 *             outputFileTracingIncludes) into /tmp on first access.
 */
function resolveDatabaseUrl(): string {
  if (process.env.VERCEL === "1") {
    const tmpDb = "/tmp/opcha.db";
    if (!existsSync(tmpDb)) {
      const candidates = [
        path.join(process.cwd(), "db", "opcha.db"),
        path.join(process.cwd(), "..", "db", "opcha.db"),
        path.join(process.cwd(), "../../db", "opcha.db"),
        "db/opcha.db",
      ];
      for (const seed of candidates) {
        try {
          if (existsSync(seed)) {
            copyFileSync(seed, tmpDb);
            break;
          }
        } catch {
          // try the next candidate path
        }
      }
    }
    return `file:${tmpDb}`;
  }
  return process.env.DATABASE_URL ?? "file:db/opcha.db";
}

process.env.DATABASE_URL = resolveDatabaseUrl();

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "production" ? ["error"] : ["query"],
  })

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db
