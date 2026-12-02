# TryGone OS — Architecture

Status: **approved; Phase 1 implemented** · Last updated: 2026-11-12

TryGone OS is a high-performance modular monolith: one Next.js application on Vercel that talks to Supabase directly under Row Level Security, plus one FastAPI service for genuinely heavy work. There's no API gateway, and there are no CRUD microservices.

---

## 1. What exists today (Phase 0 inspection)

| Item | Finding | Consequence |
| --- | --- | --- |
| `trygone-os/` (this repo) | Fresh `create-next-app`: Next **16.4.6**, React **19.3**, TypeScript, Tailwind **4.3**, shadcn `base-nova` style on **Base UI**, Zod 4, React Hook Form, TanStack Query/Table, `@supabase/ssr` 0.12, pnpm 10. `cacheComponents` and `partialPrefetching` are on. | Next 16 has breaking changes: `middleware.ts` is now **`proxy.ts`**, and reading cookies outside `<Suspense>` is a build error with Cache Components. The bundled docs in `node_modules/next/dist/docs/` are authoritative. |
| `../trygone` (public website) | Separate Next 16 app (npm). Brand tokens in `globals.css` (`--tg-forest #315b45`, `--tg-sage #9bae91`, `--tg-ivory #f7f5ef`, `--tg-clay #c47759`, ink/paper/line tokens), DM Sans + DM Serif Display + Caveat. Uses Resend for contact/application notifications and a Google Apps Script + Drive for CVs. Domain types (`Opportunity`, `Program`, `Workshop`, `MentorProfile`, `CertificationCategory`) are already shaped "for the future platform API". | Stays separately deployed and is not modified. The platform reuses the palette (you will supply `globals.css` tokens) and later replaces the Apps Script with `applications` rows + Storage. |
| Supabase config | None in either repo. | The migrations in `supabase/migrations/` define the whole schema. |
| Docker | Not used. | No local Supabase stack. Migrations run in the SQL editor; RLS is tested with PGlite (`supabase/tests/`). |

> **Security note:** `../trygone/.env.example` contains what looks like a live Resend API key (`re_…`). Example files get committed and shared. Rotate that key in Resend and replace it with a placeholder.

---

## 2. Repository layout

The Next.js app stays at the repo root (with `src/`), rather than moving into `apps/web`. A monorepo with Turborepo adds tooling before there is a second TypeScript consumer to justify it. The Python service doesn't take part in pnpm workspaces either way. If a shared package becomes necessary (e.g. email templates reused by another app), move the app into `apps/web` then; it's a mechanical change.

```
trygone-os/
├── src/
│   ├── app/
│   │   ├── (auth)/                    login, signup, forgot/reset password, auth/confirm, auth/callback
│   │   ├── (workspace)/o/[orgSlug]/   every organization-scoped screen
│   │   ├── invitations/accept/        public invitation landing page
│   │   ├── onboarding/                post-signup / post-invite onboarding
│   │   └── api/
│   │       ├── webhooks/resend/       Resend delivery events (Svix-signed)
│   │       ├── internal/email/dispatch/  outbox dispatcher (called by pg_net/pg_cron)
│   │       └── internal/jobs/…        heavy-backend callbacks (optional)
│   ├── proxy.ts                       Supabase session refresh only (Next 16 "Proxy")
│   ├── components/                    ui/ (shadcn), shell/, data-table/, forms/, brand/
│   ├── features/<domain>/             organizations, members, teams, projects, tasks, todos,
│   │                                  messaging, academy, onboarding, hr, finance, documents,
│   │                                  notifications, billing, analytics
│   │     ├── components/  hooks/  queries/  mutations/  actions/
│   │     └── validations/  types/  utils/
│   ├── emails/                        React Email templates (one file per template)
│   ├── lib/
│   │   ├── supabase/                  client.ts, server.ts, admin.ts, proxy.ts, types.ts (generated)
│   │   ├── resend/                    client, send-email, email-registry, email-events, email-logger,
│   │   │                              email-preferences, email-validation
│   │   ├── permissions/               permission keys, can(), requirePermission()
│   │   ├── heavy-backend/             signed job submission client
│   │   ├── validations/  utilities/
│   └── types/
├── heavy-backend/                     FastAPI + workers (Python, uv/pip; not a pnpm package)
├── supabase/
│   ├── migrations/                    ordered SQL, run in the SQL editor
│   ├── tests/                         PGlite RLS/RBAC tests (no Docker)
│   └── README.md                      how to apply migrations
└── docs/
```

Rules:
- A feature folder owns its queries, mutations, actions, validation and UI. Cross-feature imports go through the feature's `index.ts`.
- Pages stay thin: a page composes feature components and decides Suspense boundaries.
- `lib/supabase/admin.ts` and anything with secrets start with `import "server-only"`.

---

## 3. Request paths

```mermaid
flowchart LR
  subgraph Browser
    CC[Client Components<br/>TanStack Query]
    RT[Realtime channel]
  end
  subgraph Vercel["Next.js on Vercel"]
    RSC[Server Components]
    SA[Server Actions]
    RH[Route Handlers]
    PX[proxy.ts<br/>session refresh]
  end
  subgraph Supabase
    PG[(Postgres + RLS)]
    RPC[SECURITY DEFINER RPCs]
    AUTH[Auth]
    ST[Storage]
    RL[Realtime Broadcast]
    Q[(pgmq queue)]
    CRON[pg_cron / pg_net]
  end
  HB[FastAPI heavy backend]
  RS[Resend]

  CC -- "reads & safe writes (RLS)" --> PG
  CC -- uploads/downloads --> ST
  RT <-- private topics --> RL
  RSC -- "server reads (RLS, user session)" --> PG
  SA -- "trusted multi-step / secrets" --> RPC
  SA -- send email --> RS
  RH -- webhooks --> PG
  CRON -- "dispatch outbox" --> RH
  PG -- "jobs row → trigger" --> Q
  HB -- "read queue / write results" --> Q
  HB --> PG
  RS -- delivery events --> RH
```

### 3.1 Which path to use

| Operation | Path | Why |
| --- | --- | --- |
| Lists, boards, detail views, dashboards | **Server Component** with the server client, inside `<Suspense>`; or a **Client Component** with TanStack Query + browser client when the view is interactive (filters, Kanban, infinite scroll) | One hop to Postgres; RLS scopes the rows. |
| Simple CRUD the user owns (task title/status, comments, reactions, todos, own profile, notification read state) | **Direct Supabase write** from the client, with an optimistic update | RLS + guard triggers are the authorization. No server round trip. |
| Multi-row atomic operations that need elevated checks (create organization, invitations, accept invitation, decide leave/expense, open a DM) | **Postgres RPC** (`supabase.rpc(...)`), called from a Server Action when it also needs secrets/email, otherwise from the client | Atomic, authorization in one place, still under the user's JWT. |
| Anything needing a secret or third party (sending email, `auth.admin.*`, payment provider) | **Server Action** (form posts) or **Route Handler** (webhooks, internal callbacks) | Secrets never reach the browser. |
| Live updates | **Realtime Broadcast** on private topics (`conversation:`, `project:`, `user:`, `org:`) | DB triggers publish; RLS on `realtime.messages` authorizes. Cheaper than Postgres Changes at scale. |
| > ~30 s, CPU/memory heavy, bulk, scheduled | Insert a `jobs` row → **pgmq** → **FastAPI worker**; UI watches `user:{id}` topic | Never block a Vercel function on heavy work. |

Server Actions aren't a data-fetching API. Reads go to Supabase directly.

### 3.2 Organization scoping

- Every workspace URL is `/o/{orgSlug}/…`. There's no server-side "current organization" state, so a browser tab's org is unambiguous and links are shareable.
- The `(workspace)/o/[orgSlug]/layout.tsx` resolves the slug with **one** RPC, `my_organizations()`, which returns the user's orgs plus effective permission keys. The result feeds the org switcher and UI gating (`can("finance.view")`).
- **UI gating is cosmetic.** Every query and mutation is re-authorized by RLS and RPC checks against `auth.uid()`, so a forged `organization_id` from the client is filtered or rejected. Composite foreign keys (`(project_id, organization_id) → projects(id, organization_id)`) make cross-org references impossible at the schema level.

### 3.3 Next.js 16 specifics

- **`proxy.ts`** refreshes the Supabase session cookie (the `@supabase/ssr` pattern) and does optimistic redirects for signed-out users. It is **not** the authorization layer.
- **Cache Components:** reading the session uses `cookies()`, so session-dependent UI sits behind `<Suspense>`. Keep the session read out of layout top levels (push it into a child component) so the static shell still prerenders.
- **Caching (implemented):**
  1. *Identity* is verified on every request with `getClaims()` (local JWT check against cached JWKS, ~2 ms).
  2. *Server data cache* (`src/lib/data/loaders.ts`, `'use cache: remote'`): profile, memberships/permissions, organization profile, role matrix and the permission catalog, keyed by the **verified** user id or by an organization id taken from the caller's own memberships. Loaders use the service-role client, so they are only reachable through authorizing wrappers (`src/lib/auth/dal.ts`, `src/lib/data/organization.ts`). Freshness: served up to 30 s before background revalidation, dropped after 10 min; writes invalidate by tag (`src/lib/data/tags.ts`) via `updateTag` in Server Actions, or the `profileChanged`/`organizationChanged` actions after a direct client write.
  3. *Authorization decisions* in Server Actions (`requirePermission`) always read memberships fresh, never from the cache.
  4. *Client router cache:* `experimental.staleTimes.dynamic = 300`, so revisiting a page within five minutes is instant. Writes call `router.refresh()` (inside the same transition when something is shown optimistically) or expire a tag, either of which clears it.
  5. *Freshness:* open project pages, boards, conversations and the bell update over Realtime; a project page shown again from cache refreshes itself; the header's **Refresh** button (`src/lib/data/refresh.ts`) expires the caller's tags and renders the page again.
  - Not cached: email logs, notification preferences and anything finance/HR (fresh reads under RLS).
  - **Rule for new features:** a write that changes cached data must invalidate its tag (e.g. Phase 2 role changes → `tags.userOrgs(memberId)` and `tags.orgRoles(orgId)`; member removal → `tags.userOrgs(memberId)` and `tags.org(orgId)`).
  - `'use cache: private'` is not used: the Supabase auth client reads the clock, which Cache Components rejects inside private caches and prefetch prerenders. `lib/supabase/server.ts` calls `connection()` so Supabase-session renders are always request-time.
- Never put RLS-scoped data in a cache keyed by anything other than an authorized id, and keep loaders out of pages and components.
- Client Components that use TanStack Query in the layout (the notifications bell) render client-only after hydration, because TanStack Query reads the clock while creating query state.
- Re-verify the session in every Server Action and Route Handler.

### 3.4 Supabase clients

| File | Used by | Key | Notes |
| --- | --- | --- | --- |
| `lib/supabase/client.ts` | Client Components | publishable (`sb_publishable_…`) or legacy anon | `createBrowserClient`, singleton |
| `lib/supabase/server.ts` | Server Components, Actions, Route Handlers | publishable | `createServerClient` with `cookies()`; acts as the user |
| `lib/supabase/proxy.ts` | `src/proxy.ts` | publishable | refresh-only `updateSession` |
| `lib/supabase/admin.ts` | trusted server code only | secret (`sb_secret_…`) or legacy service_role | `import "server-only"`; bypasses RLS; used for `auth.admin.*`, webhooks, outbox dispatch |

Generate types with `pnpm gen:types` (writes `src/types/database.types.ts`; Supabase CLI, no Docker needed) and pass `Database` to every client.

---

## 4. Data model principles

Full detail: [database-erd.md](database-erd.md).

- One Supabase project per environment. Application tables live in `public` (the Data API's exposed schema). Security helpers, token hashes, rate limits and reminder bookkeeping live in **`private`**, which isn't exposed.
- Every organization-owned row has `organization_id`. Child rows inherit it via triggers, so clients can't forge it.
- Authorization reads memberships and roles through `SECURITY DEFINER` helpers, and policies call them as `col in (select private.fn())` so Postgres evaluates them once per statement.
- Guard triggers enforce state machines and field-level rules RLS can't express: no privilege escalation, last-owner protection, no self-approval, learners can't grade themselves, append-only ledgers.
- `created_at`/`updated_at` everywhere; `deleted_at` soft delete on user-facing content (projects, tasks, messages, documents, organizations); append-only `audit_logs` for sensitive tables.

---

## 5. Heavy-backend boundary

The FastAPI service is **not** a second API. It owns only work that is long-running, bulk, CPU/memory-heavy, or scheduled beyond simple SQL:

| In scope | Out of scope (stays in Next.js / Postgres) |
| --- | --- |
| Large report generation (PDF/XLSX), bulk exports | Any CRUD |
| Bulk imports (members, applicants) | Single emails, notifications |
| Document processing (PDF parsing, thumbnails, OCR) | Reminder scheduling (SQL in pg_cron) |
| Analytics roll-ups, materialized metrics | Permission checks for UI |
| Bulk certificate PDF generation | Webhooks from Resend / payments |
| Long-running third-party integrations | |

Contract:
1. Next.js (as the user) inserts into `public.jobs` under RLS (`jobs: authorized members submit` checks the job type's permission).
2. A trigger enqueues `{job_id, type}` on the pgmq queue `heavy_jobs`.
3. The worker reads the queue (`pgmq.read` with a visibility timeout), calls `job_is_authorized(job_id)` to re-check the requester, sets `running`, processes, writes files to the `exports` bucket at `{org}/{job_id}/…`, sets `succeeded`/`failed` + `result`, then `pgmq.delete`s the message.
4. The UI listens on `user:{uid}`. Job updates are broadcast by trigger, so no polling.
5. Optional synchronous calls from Next.js to FastAPI (rare) use `HEAVY_BACKEND_URL` with an HMAC signature over `HEAVY_BACKEND_SECRET`; the service is not publicly documented.

The worker connects to Postgres directly (Supavisor session pooler) as a dedicated role, not with user JWTs. Every query it runs is scoped by the job's `organization_id`.

---

## 6. Security model (summary)

- Supabase Auth is the only identity provider. Auth emails go through Resend SMTP.
- RLS on every table; `anon` has **no** table privileges (only the `get_invitation` RPC; certificates are verified through the keyed `/api/v1`).
- Permissions are per organization via roles. A user's profile never carries a role. See [rbac-matrix.md](rbac-matrix.md).
- Invitation tokens are 256-bit random, stored as SHA-256 only, single-use, expire, and are bound to the invited email.
- Rate limits for sensitive RPCs (`private.check_rate_limit`), plus Supabase Auth's own rate limits.
- Secrets are server-only (`NEXT_PUBLIC_` is only for URL and publishable key).
- Webhooks are verified (Svix signature for Resend), and handling is idempotent on the provider event id.
- Finance and HR data and their audit rows are invisible without `finance.view` / `hr.view`, even to administrators.

---

## 7. Performance rules

- One round trip per view where possible: RPCs for aggregated sidebar data (`my_organizations`, `my_unread_counts`), `Promise.all` for independent reads, embedded selects (`tasks(*, task_assignees(user_id))`) instead of N+1.
- Paginate everything that grows (keyset pagination on `created_at, id` for messages, activity and audit logs).
- Indexes exist for every RLS predicate and common filter (see migrations).
- At most one realtime channel per visible scope (the open conversation, the open project, the user topic, org presence).
- Optimistic updates for direct writes; reconcile on realtime events.
- Email and other side effects are asynchronous: database triggers enqueue, and the dispatcher sends outside the user's request.
- No private data in shared caches.
