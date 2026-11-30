# TryGone OS — Roadmap

Each phase ends with something deployed and tested. A feature counts as "done" only when its happy path and its negative authorization cases are verified.

## Phase 0: Inspection and architecture ✅ (this delivery)

- [x] Inspected `trygone-os` (fresh Next 16.4 app) and `../trygone` (public site, brand tokens, Resend usage)
- [x] `docs/architecture.md`, `database-erd.md`, `rbac-matrix.md`, `email-system.md`, `deployment.md`, `roadmap.md`
- [x] Complete schema as 14 SQL migrations (86 public tables, 207 RLS policies) with guards, notifications, realtime, scheduling
- [x] RLS/RBAC test harness without Docker (PGlite): 52 cases passing
- [x] **Your review and approval**
- [x] Migrations applied (0100–1100, 1300, 1400). **1200_realtime is missing** on the project and must be applied.

## Phase 1: Foundation (implemented 2026-11-12)

Done: 1–7, auth templates for 8, and an end-to-end verification script (46 checks against the real project: auth, proxy, org creation, RBAC, RLS, guards, direct CRUD, realtime, email outbox → Resend → logs). Remaining: apply migration 1200; configure Resend SMTP in Supabase Auth (`scripts/apply-auth-config.mjs`); Vercel project + env vars + Vault secrets (9); Vitest/Playwright in CI (10).

1. `globals.css` with your palette (Forest/Sage/Ivory/Clay mapped to shadcn tokens, light + dark), fonts (DM Sans / DM Serif Display, matching the website)
2. Supabase clients (`client`, `server`, `admin`, `proxy`), generated types, `src/proxy.ts`
3. Auth screens: login (password + email OTP), signup, confirm, forgot/reset password, sign out; `/auth/confirm` route
4. Data access layer: `getCurrentUser`, `getMyOrganizations` (`use cache: private`), `requirePermission`
5. App shell: sidebar, topbar, org switcher, global search (placeholder), notifications bell (realtime `user:` topic), user menu, breadcrumbs, responsive
6. Organization creation + onboarding (`create_organization`)
7. Email infrastructure: registry, React Email layout, `sendEmail`, dispatcher route, Resend webhook route, email logs page
8. Resend SMTP for auth; auth templates
9. Vercel project, env vars, staging + production
10. Tests: Vitest setup, Playwright smoke (sign up → create org → see dashboard), RLS suite in CI

Exit: a new user can sign up, confirm by email (via Resend), create an organization and land in the shell on `app.trygone.com`.

## Delivered 2026-11-29 (parts of phases 2–4)

Invitations (email and copyable token links, resend, revoke, accept for new and existing users, optional Resend template), People page (roles, removal), Client role, super admin access, projects (board with drag and drop, list, task detail, subtasks, assignees, comments, activity, My tasks), project access by person and role, project discussion. Requires migration `20261129000100`.

Added next (requires `20261129000200`): channels, direct and group messages, attachments on tasks and messages, departments and teams, role editor, HR (attendance, leave and balances, holidays, employee details and history, performance reviews).

Then (`20261129000300`, `000400`): administrators control everything, clients see progress but not staff, shadcn dropdowns, project progress, error page, schema check.

Then (`20261129000500`): invitation-only access, internal comments and team chat, enforced leave limits, search, labels, sprints, load earlier messages, password reset through Resend, error log, backup script, CI.

Then (`20261129000600`): public pages, access requests with approval, one organization per person, view-only clients.

Then (`20261129000700`): channel and group creators own what they create.

Then (`20261129000800`): one organization per account, organization logos, live progress for clients. In the app: role dashboards, drag-and-drop board, chat layout with live sidebar, desktop notifications, Refresh button, resizable sidebar, custom scrollbars.

Then (`20261130000100`): member IDs, certificates (single and bulk, saved to Google Drive, public verification), then (`20261130000200`) each organization's own certificate templates.

Desktop notifications need an open tab. Reaching a closed browser needs Web Push (a service worker and server keys).

Not built: onboarding emails, milestones, task dependencies, time tracking, calendar, message threads and reactions. Apart from certificates, academy is untouched, as are finance and phases 7–8.

## Phase 2: Organization and people

Members directory (TanStack Table), invitations (create, resend, revoke, accept for new and existing users), roles and permissions editor (escalation-safe), departments, teams, person profiles (employee/intern/student/trainer/mentor), member suspend/remove, onboarding checklist, `ORGANIZATION_INVITATION`, `WELCOME`, `ROLE_CHANGED` emails.

## Phase 3: Projects and tasks

Projects (create, settings, members, workflow editor), tasks (Kanban with dnd-kit, list, calendar, My Tasks, Team Tasks, overview), task detail (description, subtasks, assignees, labels, dependencies, comments with mentions, attachments, activity, time tracking), milestones, sprints, todos, notifications center, realtime on `project:` topics, task emails.

## Phase 4: Communication

Channels (browse/join, public/private), DMs and groups, threads, reactions, mentions, pins, attachments, unread counts and read cursors, typing + presence (client broadcast), message search (`tsvector`), mention emails, conversation digest.

## Phase 5: Academy

Programs, batches, staff assignment, applications pipeline (and connect the public website's application form to `applications` + Storage, retiring the Apps Script), enrollments, courses/lessons, progress, assignments/submissions, evaluations, certificates (PDF via heavy backend later; verification wired to the website's verifier), workshops, mentorship sessions.

## Phase 6: HR and finance

Attendance (check in/out, HR corrections, holidays), leave (types, balances, requests, approvals), employment records, performance reviews; finance: categories, budgets with alerts, expenses with receipt upload and approvals, invoices and payments, ledger, finance dashboard (Recharts).

## Phase 7: Heavy backend

FastAPI service, pgmq consumer, job authorization re-check, report generation (PDF/XLSX), large exports to the `exports` bucket, bulk imports, certificate PDFs, analytics roll-ups, digests; job progress UI.

## Phase 8: Advanced operations

Analytics dashboards, recruitment ATS, CRM/partnerships, knowledge base, workflow automation, SaaS billing (provider integration via webhooks into `subscriptions`), asset management, helpdesk, OKRs/KPIs.

## Open decisions (need your input)

1. **Sender addresses/subdomains:** confirm `auth.trygone.com` / `notify.trygone.com`, or give the ones you want.
2. **Supabase region and plan:** pick the region nearest your users; set Vercel's function region to match.
3. **Staging project:** OK to create a second Supabase project for staging/previews?
4. **Heavy backend host:** Fly.io, Railway, Render or Cloud Run (only needed by Phase 7).
5. **Currency:** finance tables default to `USD` with a per-record currency. Should the default be your local currency?
6. **Payment provider** for SaaS billing / program fees (Stripe or a local gateway), only needed by Phase 8.
