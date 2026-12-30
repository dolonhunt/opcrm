# OP CHA — Franchise Operations CRM (full version)

Daily task tracking, franchise lead pipeline, sales-call & follow-up tracking,
meetings, notices and management reports for OP CHA. Built per
**OP_CHA_Final_Build_Spec v1.0**.

This is the **full "better version"** of the BD team's tracker — it replaces
both the Google-Sheet tracker and the earlier simplified build (v1.2–v1.4):
every lead gets a call history, enforced follow-ups and a live pipeline, and
the public online form feeds leads straight into the CRM.

## What's inside

### Lead pipeline (sales calls + follow-ups — the core upgrade)
- **7-stage pipeline** — new → contacted → interested → visit_scheduled →
  visited → negotiation → converted / lost
- **Log-call sheet** — one-tap outcome chips (answered / no answer / busy /
  switched off / wrong number / callback), optional interest (hot/warm/cold),
  note, duration, and a **required next follow-up** (quick +1/+2/+3 days or
  custom). Logging a call auto-updates the lead: contacted flag, attempts
  counter, last outcome, owner claim, stage new → contacted.
- **Call history** — every call against a lead is kept as a timeline in the
  lead detail view (who called, outcome, note, follow-up set).
- **Sales home** — overdue follow-ups in red at the top (tap to log the call),
  today's and tomorrow's office visits, daily stats (my leads / calls today /
  answered / overdue).
- **Boss priority star** — admin marks priority leads (amber star); priority
  leads sort first and can be filtered.
- **Visit scheduling** at Head Office with host, date/time and status
  (planned / done / rescheduled / no-show).
- **Public online lead form** at **`/lead-form`** — share the link (posts,
  ads, WhatsApp); submissions land directly in Leads with source
  `online_form` (bilingual English/বাংলা, honeypot + rate-limit + duplicate
  phone protection). Share it from CRM → Upload Leads screen.
- **Upload Leads** — paste/pick a CSV, auto-map columns, preview validity and
  import in bulk (duplicate phones protected).

### Daily operations
- Morning/evening check-in, today board, my tasks (self / assigned /
  unplanned), progress + fail reasons
- Meetings with agenda, decisions and action items
- Notices board (pin, priority, read tracking)
- Admin dashboards, team progress, lead board, reports (short + docx + boss
  overview), user management (roles: admin / ops / sales / member / viewer)

## Stack

- **Next.js 16** (App Router) + TypeScript + Tailwind CSS 4 + shadcn/ui
- **Prisma ORM** + Postgres (Neon on Vercel; runtime URL resolution in
  `src/lib/db.ts`)
- Cookie-based session auth (`opcha_session` → `OpSession` table)
- EN / বাংলা / 中文 UI

## Roles

| Role   | Landing page | Capabilities                                            |
| ------ | ------------ | ------------------------------------------------------- |
| admin  | Dashboard    | Users, assignment, notices, all reports, priority star  |
| ops    | Admin (ops)  | Lead intake, upload, task assignment                     |
| sales  | Sales home   | My leads, follow-ups, log calls, seven-point, profile   |
| member | My tasks     | Personal tasks + notices                                 |
| viewer | Reports      | Read-only dashboards                                      |

## Local development

```bash
bun install            # runs `prisma generate` via postinstall
cp .env.example .env   # set DATABASE_URL to a Postgres URL (e.g. Neon dev branch)
bun run dev            # http://localhost:3000
```

Create the tables once against your Postgres:
`bunx prisma db push` (schema and seed script notes below).

First user: the `login` screen shows **demo quick-login only outside
production**; on production builds use your own credentials (create users via
`bunx prisma db push` + a seed of your choice, or temporarily set
`NEXT_PUBLIC_OPCHA_DEMO=1`).

## Deployment (Vercel + Neon)

`src/lib/db.ts` resolves the database URL at runtime from `DATABASE_URL` /
`POSTGRES_PRISMA_URL` / `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING` (Neon
pooled first). Set `DATABASE_URL_UNPOOLED` for Prisma's direct connection
(the Vercel Neon integration provides these automatically).

- `NEXT_PUBLIC_APP_URL` — set to the production https URL so the session
  cookie gets the `Secure` flag
- `OPCHA_COOKIE_SECURE` — force (`true`) or disable (`false`) the cookie
  Secure flag explicitly
- `NEXT_PUBLIC_OPCHA_DEMO` — set `1` to expose demo quick-login buttons in
  production (not recommended)

**Schema compatibility:** identical `Op*` tables as the previous v1.4
deployment (including `OpLead.priority`), so redeploying does not require a
database migration.

## Project layout

```
src/app/                    root = CRM (client app shell)
src/app/lead-form/          PUBLIC online lead form (no login)
src/app/api/opcha/          auth, leads, calls, followups, tasks, daily,
                            meetings, notices, users, stats, reports,
                            public/lead (public form intake)
src/components/app/opcha/  screens + sheets (login, shell, nav, today,
                            my-tasks, sales-home, leads, log-call-sheet,
                            seven-point, lead-dashboard, upload-leads,
                            meetings, notices, reports, users, profile,
                            admin dashboards, public-lead-form)
src/lib/opcha/              auth, http, phone, time, i18n (en/bn/zh), types
prisma/schema.prisma        Op* models (Postgres)
```
