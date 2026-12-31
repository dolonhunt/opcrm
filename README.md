# OP CHA — Franchise Leads CRM

A **leads-only** CRM for the OP CHA / Cha Town franchise BD team.
Next.js 16 (App Router) + TypeScript + Tailwind v4 + shadcn-style UI +
Prisma + Postgres (Neon on Vercel). Two roles, one job: work every lead
from the first call to the close — **one step at a time**.

## The guided flow (new)

Open a lead and the CRM shows the single next step — no walls of forms:

1. **Contact** — call / WhatsApp buttons, one-tap outcome chips
   (answered / no answer / busy / switched off / callback / wrong number),
   a required follow-up with +1/+2/+3-day shortcuts, optional note.
   Saving moves the lead `new → contacted` automatically.
2. **Interest** — one tap sets hot / warm / cold / not interested, plus
   optional budget and preferred area (`→ interested`).
3. **Visit** — schedule the Head-Office visit (date, time, host) in one
   card; later mark it **Visited** or **No-show** in one tap.
4. **Close** — *Deal won*, *Lost* (with reason chips), or *Cannot work
   this lead* → the wasted-review queue for the operation lead.

Each step advances automatically — sales can walk the whole pipeline
tapping one button at a time. The full detail sheet, edit form and
journey timeline stay folded under **All details** / **Journey**.
Sales home opens with **Work next lead** — the most urgent lead of the
moment (overdue first, then today's visit, then any active lead).

## Roles

| Role | Landing | What they see |
| --- | --- | --- |
| **admin** (operation lead) | Dashboard | **All leads**, whole-book KPIs + stage funnel, per-salesperson performance (leads, calls 7d, answered, conversions, overdue, wasted), the wasted-review queue, import, user management |
| **sales** (salesperson) | My home | **Only the leads assigned to them** — work-next-lead queue, overdue follow-ups, today's/tomorrow visits, day stats |

- **Nothing gets wasted silently** — a wasted mark needs a reason and goes
  to the supervisor's review queue (confirm or restore).
- **Filters** — stage, interest, last call outcome, overdue, priority,
  wasted, owner (admin) + search; each pill carries live counts.
- **Public lead form** at `/lead-form` — share the link; submissions land
  straight in Leads (source `online_form`), no login needed.
- **Upload Leads** — paste/pick a CSV, auto-map columns, bulk import with
  duplicate-phone protection.
- EN / বাংলা / 中文 interface per user.

## Login

The first auth request **auto-seeds a demo roster** (password
`opcha2026`) on an empty database: `hasnain@opcha.com` (operation lead),
`rimi@opcha.com`, `mehedi@opcha.com`, … (sales). Change passwords from
the Profile screen. Load the real team + tracker sheet at runtime via
`POST /api/opcha/admin/bootstrap` (PII never sits in git).

## Local development

```bash
bun install              # postinstall runs prisma generate
cp .env.example .env     # set DATABASE_URL to a Postgres URL (e.g. Neon)
bunx prisma db push      # create the Op* tables once
bun run dev
```

Optional data tools:

```bash
bun scripts/opcha-seed.ts                 # demo accounts (idempotent)
python3 scripts/extract_tracker_json.py   # xlsx -> scripts/tracker-data/
bun scripts/import-bd-tracker.ts           # upsert leads by phone
```

## Deployment (Vercel + Neon)

- `src/lib/db.ts` resolves the database URL at runtime — it accepts
  `DATABASE_URL` or the Vercel/Neon integration variables
  (`POSTGRES_PRISMA_URL` / `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING`)
  and runs an **additive, idempotent schema guard** on every serverless
  instance (no manual migration on redeploy).
- Env vars: the database URL(s) above, `OPCHA_COOKIE_SECURE=true` for
  HTTPS, optional `NEXT_PUBLIC_OPCHA_DEMO=1` for one-tap demo logins.
- `prisma generate` runs via postinstall during the Vercel build.

After deploying, load production data once from an admin session:

```bash
curl -c ck.txt -X POST "$APP_URL/api/opcha/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"<admin email>","password":"<password>"}'
curl -b ck.txt -X POST "$APP_URL/api/opcha/admin/bootstrap" \
  -H 'Content-Type: application/json' -d @bootstrap-payload.json
```

## Layout

```
src/app/page.tsx            CRM (root) — /crm alias kept
src/app/lead-form/          public lead form
src/app/api/opcha/**        auth, leads, calls, followups, stats, users,
                            import, admin/bootstrap, public/lead
src/components/app/opcha/   screens incl. lead-steps.tsx (the guided flow)
prisma/schema.prisma        OpUser / OpSession / OpLead / OpCall / OpAuditLog
```
