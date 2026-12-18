# OP CHA — Franchise Operations CRM

Daily task tracking, franchise lead pipeline, meetings, notices and management
reports for OP CHA. Built per **OP_CHA_Final_Build_Spec v1.0**.

## Stack

- **Next.js 16** (App Router) + TypeScript
- **Prisma ORM** + SQLite (`db/opcha.db`, seeded)
- **Tailwind CSS 4** + shadcn/ui (New York) + Lucide icons
- **Recharts** for reports, **docx** for report export
- Cookie-based session auth (`opcha_session` → `OpSession` table)

## Roles

| Role   | Landing page        | Capabilities                                        |
| ------ | ------------------- | --------------------------------------------------- |
| admin  | Admin dashboard     | Users, assignment, notices, all reports, exports      |
| ops    | Admin (ops scope)   | Lead intake, upload, task assignment                  |
| sales  | Sales home          | My leads, follow-ups, log calls, seven-point, profile |
| member | My tasks            | Personal tasks + notices                              |
| viewer | Reports             | Read-only dashboards                                  |

## Local development

```bash
bun install          # runs `prisma generate` via postinstall
cp .env.example .env # DATABASE_URL=file:../db/opcha.db
bun run dev          # http://localhost:3000
```

The repository ships a seeded SQLite database at `db/opcha.db`
(admin, ops, sales, member and viewer demo accounts plus lead/task data).

## Deployment (Vercel)

`src/lib/db.ts` handles the serverless case: on Vercel it hydrates a writable
copy of the bundled `db/opcha.db` into `/tmp` on first access (the file is
carried into the lambda via `outputFileTracingIncludes` in `next.config.ts`).

> **Note:** Vercel serverless functions have an ephemeral filesystem. Data
> written after deployment persists only for the lifetime of a warm function
> instance and is not shared across instances. For durable writes, point
> `DATABASE_URL` at a hosted database (e.g. Postgres) and adjust the Prisma
> `provider`.

## Project layout

```
src/
  app/
    page.tsx              # CRM entry (OpchaApp at "/")
    api/opcha/**          # auth, tasks, leads, calls, meetings, notices, reports...
    globals.css           # Tailwind + OP CHA theme tokens and brand fonts
  components/
    app/opcha/             # feature UI (dashboards, leads, seven-point, ...)
    ui/                    # shadcn/ui primitives used by the CRM
  lib/
    db.ts                  # Prisma client (Vercel /tmp hydration)
    opcha/                 # auth, hashing, http helpers, i18n, types
  hooks/
    use-mobile.ts
prisma/schema.prisma       # Op* models only
db/opcha.db                # seeded SQLite database (committed)
```
