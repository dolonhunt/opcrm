# OP CHA — Lead CRM (leads-only build)

A simple, modern lead CRM for the OP CHA franchise team, built on the BD
team's Google-Sheet tracker. **Two teams only:**

| Role | Landing | What they see |
| --- | --- | --- |
| **admin** (operation lead) | Dashboard | **All leads**, the full pipeline from first contact to close, per-salesperson performance, the wasted-lead review queue, import + user management |
| **sales** (salesperson) | My home | **Only the leads assigned to them** — their follow-ups, calls, visits and their own recent leads |

## What's inside

### Every lead, first contact → end
- **7-stage pipeline** — new → contacted → interested → visit scheduled →
  visited → negotiation → converted / lost — with a stage stepper and a
  journey timeline on every lead (calls + every recorded change).
- **Pill filters (three rows, like the tracker)** — stage, temperature
  (hot / warm / cold / not interested / overdue / priority / wasted) and
  last call outcome (answered / no answer / busy / switched off / wrong
  number / callback later), each with live counts, plus search and a
  salesperson drill-down for the operation lead.
- **Log-call sheet** — outcome chips, interest, note, duration and a
  **required next follow-up**; logging a call auto-updates the lead
  (contacted flag, attempts, last outcome, owner claim, stage new →
  contacted).
- **Wasted-lead review** — a salesperson can mark a lead they could not
  work as wasted (reason + note); it is flagged immediately and the
  operation lead **confirms or restores it** from the dashboard queue.
- **Admin dashboard** — whole-book KPIs (total / new / in progress /
  converted / lost / overdue / wasted review / unassigned), the stage
  funnel, a per-salesperson performance table (leads, calls 7d, answered,
  conversions, overdue, wasted) and the wasted review queue.
- **Sales home** — overdue follow-ups in red, today's and tomorrow's office
  visits, daily stats, my recent leads.
- **Public online lead form** at `/lead-form` — share the link (posts,
  ads, WhatsApp); submissions land straight in Leads.
- **Upload Leads** — paste/pick a CSV, auto-map columns, bulk import with
  duplicate-phone protection.

## Stack

- Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- Prisma + Postgres (Neon on Vercel; runtime URL resolution in `src/lib/db.ts`)
- Cookie-based session auth (`opcha_session` → `OpSession`)
- EN / বাংলা / 中文 UI

## Local development

```bash
bun install              # runs prisma generate via postinstall
cp .env.example .env      # set DATABASE_URL to a Postgres URL (e.g. Neon)
bunx prisma db push       # create the Op* tables once
bun run dev
```

Load the team + the tracker sheet locally (PII stays out of git):

```bash
bun scripts/opcha-seed.ts                 # admin + sales accounts
python3 scripts/extract_tracker_json.py   # xlsx -> scripts/tracker-data/
bun scripts/import-bd-tracker.ts          # upsert leads by phone
```

## Deployment (Vercel + Neon)

`src/lib/db.ts` resolves the database URL at runtime and runs an
**additive, idempotent schema guard** (`ensureSchema`) on every serverless
instance — the wasted-* columns are added with `ADD COLUMN IF NOT EXISTS`,
so redeploying needs no manual migration.

After deploying, load the production data once from an admin session
(PII never sits in the repo):

```bash
curl -c ck.txt -X POST "$APP_URL/api/opcha/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"<admin email>","password":"<password>"}'
curl -b ck.txt -X POST "$APP_URL/api/opcha/admin/bootstrap" \
  -H 'Content-Type: application/json' \
  -d @bootstrap-payload.json
```

`POST /api/opcha/admin/bootstrap` (admin only) upserts users, deactivates
listed stale accounts and imports tracker rows — idempotent, safe to re-run.

## Project layout

```
src/app/                    root = CRM (client app shell)
src/app/lead-form/          PUBLIC online lead form (no login)
src/app/api/opcha/          auth, leads, calls, followups, users, stats,
                            admin/bootstrap, public/lead (form intake)
src/components/app/opcha/  login, shell, admin dashboard, sales home,
                            leads (pill filters), pipeline, upload, users…
src/lib/opcha/              auth, http, phone, time, serialize, tracker-map,
                            i18n (en/bn/zh), types
prisma/schema.prisma        OpUser / OpSession / OpLead / OpCall / OpAuditLog
```
