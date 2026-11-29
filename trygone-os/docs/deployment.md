# TryGone OS — Deployment

## 1. Topology

| Component | Where | Domain |
|---|---|---|
| TryGone OS (Next.js, frontend + app backend) | Vercel project `trygone-os` | `app.trygone.com` |
| Public website | Vercel project `trygone` (unchanged, separate) | `trygone.com` |
| Database, Auth, Storage, Realtime, Queues, Cron | Supabase Cloud | `<ref>.supabase.co` (optional custom domain `api.trygone.com`) |
| Heavy backend (FastAPI API + worker) | Dedicated compute: a container on Fly.io, Railway, Render or Google Cloud Run (worker needs an always-on process) | private, e.g. `jobs.internal.trygone.com` |
| Email | Resend | `auth.trygone.com`, `notify.trygone.com` |

## 2. Environments

| Env | Vercel | Supabase | Resend |
|---|---|---|---|
| Local | `pnpm dev` | **staging** project (no Docker, so no local stack) | test API key, `delivered@resend.dev` recipients |
| Preview | every PR | **staging** project | test key |
| Production | `main` | **production** project | production keys |

Two Supabase projects keep preview data and migrations away from production. Preview deployments must never get production secrets: in Vercel, scope each variable to its environment.

## 3. Environment variables

| Variable | Scope | Notes |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | public | `https://app.trygone.com` / preview URL / `http://localhost:3000` |
| `NEXT_PUBLIC_SUPABASE_URL` | public | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | `sb_publishable_…` (legacy projects: anon key; the old name `NEXT_PUBLIC_SUPABASE_ANON_KEY` works the same) |
| `SUPABASE_SECRET_KEY` | **server** | `sb_secret_…` (legacy: `SUPABASE_SERVICE_ROLE_KEY`). Used only in `lib/supabase/admin.ts` |
| `RESEND_API_KEY` | **server** | sending key for `notify.trygone.com` |
| `RESEND_WEBHOOK_SECRET` | **server** | from the Resend webhook settings |
| `EMAIL_FROM_NOTIFICATIONS` | server | `TryGone <notifications@notify.trygone.com>` |
| `EMAIL_FROM_FINANCE` | server | `TryGone Finance <finance@notify.trygone.com>` |
| `EMAIL_REPLY_TO` | server | `info@trygone.com` |
| `RESEND_INVITATION_TEMPLATE_ID` | server | optional; published Resend template built from `resend-templates/organization-invitation.html` |
| `INTERNAL_API_SECRET` | **server** | equals Vault secret `internal_api_secret`; authenticates pg_net → `/api/internal/*` |
| `HEAVY_BACKEND_URL` | server | |
| `HEAVY_BACKEND_SECRET` | **server** | HMAC key for Next.js ↔ FastAPI calls |

Only `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL` and the publishable key may start with `NEXT_PUBLIC_`. Server modules that read secrets import `server-only`.

Heavy backend env: `DATABASE_URL` (Supavisor **session** pooler, dedicated `jobs_worker` role), `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (Storage uploads), `HEAVY_BACKEND_SECRET`, `RESEND_API_KEY` (only if it sends reports by email).

## 4. Database migrations (no Docker)

Now: run each file in `supabase/migrations/` **in filename order** in the Supabase SQL editor, first on staging, then on production. See `supabase/README.md`.

Later (recommended once the team grows): the Supabase CLI works against remote projects without Docker:

```bash
pnpm dlx supabase login
pnpm dlx supabase link --project-ref <staging-ref>
pnpm dlx supabase db push               # applies pending files in supabase/migrations
pnpm dlx supabase gen types typescript --project-id <ref> > src/lib/supabase/types.ts
```

If you switch from the SQL editor to `db push`, first mark the already-applied files as applied (`supabase migration repair --status applied <version>` for each) so they aren't re-run. Confirm the exact commands against the CLI docs at that time.

Rules:
- Migrations are forward-only. Fix mistakes with a new migration, never by editing an applied one.
- Each migration ends with the grants block from `1400_defaults_and_grants.sql` if it adds tables.
- RLS tests (`node supabase/tests/run.mjs …`) must pass before applying.
- Destructive changes (drop/rename column) follow expand → migrate → contract across two deploys.

## 5. Supabase project checklist

- [ ] Authentication → URL configuration: Site URL, redirect URLs (prod, `https://*-<team>.vercel.app/**`, localhost)
- [ ] Authentication → SMTP: Resend (see `email-system.md`), templates updated
- [ ] Authentication → providers: Email (confirm email ON); others later
- [ ] Authentication → rate limits reviewed after SMTP
- [ ] API → Data API exposed schemas: `public` only (`private` must NOT be exposed)
- [ ] Realtime → settings: disable public channel access (private channels only)
- [ ] Database → Extensions/Integrations: `pg_cron`, `pg_net`, Queues (`pgmq`) enabled
- [ ] Vault secrets `app_url`, `internal_api_secret`
- [ ] Database → roles: create `jobs_worker` login role for the heavy backend (grants documented when Phase 7 starts)
- [ ] Backups: daily (Pro plan) plus PITR for production once finance data is live
- [ ] Network restrictions / SSL enforcement on for production

## 6. Vercel configuration

- Framework preset Next.js, package manager pnpm, Node 20+ (match `@types/node`), root directory = repo root.
- Production branch `main`; Preview for all other branches.
- Domains: `app.trygone.com` (production).
- Function region close to the Supabase region. The project is in **ap-south-1 (Mumbai)**, so `vercel.json` pins functions to **`bom1`**. Vercel's default (`iad1`, Washington) would add ~200 ms to every query. If the Supabase project moves, change both together.
- **Limits:** check the current Vercel docs and the project's plan for function max duration, memory and request body size before implementing anything heavy. Design rule regardless of plan: user-facing requests do < ~2 s of work, `/api/internal/email/dispatch` processes ≤ 25 emails per call, and anything bulk goes to the heavy backend.
- Cron: not needed on Vercel (pg_cron drives schedules), which avoids plan limits on cron frequency.

## 7. Checks, monitoring, rollback

| Stage | What |
|---|---|
| PR | `pnpm lint`, `tsc --noEmit`, Vitest, RLS tests (PGlite), Playwright smoke on the preview URL |
| Merge | Vercel production build; migrations applied to production **before** promoting code that depends on them |
| Runtime | Vercel logs + Observability; Supabase logs (API, Postgres, Auth, Realtime); Resend dashboard and `email_logs`; Sentry for Next.js and FastAPI (recommended) |
| Alerts | outbox rows `failed` > 0, oldest `queued` > 10 min, jobs `failed`, Postgres CPU / connection saturation |
| Rollback | Vercel instant rollback to the previous deployment. Database: forward-fix migration (keep migrations backward compatible for one release so rollback of code is always safe). PITR for data loss. |

## 8. Heavy backend deployment (Phase 7)

- One container image, two processes: `uvicorn app.main:app` (small internal API, health checks, synchronous signed requests) and `python -m app.workers.queue` (pgmq consumer loop: `pgmq.read('heavy_jobs', vt => 300, qty => 5)`, process, `pgmq.delete`).
- Scale workers horizontally; pgmq visibility timeouts guarantee each job is processed by one worker at a time and retried if a worker dies.
- Separate deploy pipeline (own repo directory, own CI job, own secrets). It shares only the database and storage with the web app.

## 9. Before the first real users

1. Create a **second Supabase project** for testing. Apply all migrations there and use it for local work, previews and the browser tests.
2. Deploy to Vercel (root directory `trygone-os`). Set every variable from `.env.example`, with `NEXT_PUBLIC_APP_URL` set to the public address: invitation and reset links use it.
3. In Supabase → Authentication → URL configuration, set the site URL to that address.
4. Add the Vault secrets `app_url` and `internal_api_secret` so reminders are sent.
5. In Resend, add a webhook to `/api/webhooks/resend` and set `RESEND_WEBHOOK_SECRET`.
6. Turn on daily database backups in Supabase (a paid plan). `pnpm backup` is a manual export, not a replacement.
7. Change the super admin password to a long, unique one.
