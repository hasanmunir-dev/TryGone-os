# Supabase: migrations and tests

## Applying the migrations (SQL editor)

Run on the **staging** project first, then production. Paste each file into Supabase Dashboard → SQL Editor → New query, run it, and continue only when it succeeds.

| # | File | Contents |
|---|---|---|
| 1 | `20261112000100_foundation.sql` | extensions, `private` schema, trusted context, tokens, rate limiter |
| 2 | `20261112000200_identity_organizations_rbac.sql` | profiles, organizations, memberships, roles, permissions, invitations, RPCs |
| 3 | `20261112000300_people_teams.sql` | departments, teams, person profiles |
| 4 | `20261112000400_projects_tasks_todos.sql` | projects, workflow, tasks and children, todos |
| 5 | `20261112000500_communication.sql` | conversations, channels, messages, threads, reactions |
| 6 | `20261112000600_notifications_email.sql` | notifications, preferences, email outbox/logs/events |
| 7 | `20261112000700_academy.sql` | programs → certificates, workshops, mentorship |
| 8 | `20261112000800_hr.sql` | attendance, leave, employment records, reviews |
| 9 | `20261112000900_finance.sql` | budgets, expenses, invoices, payments, ledger |
| 10 | `20261112001000_documents_storage.sql` | documents, storage buckets and policies |
| 11 | `20261112001100_audit_billing_jobs.sql` | audit log, subscriptions, jobs + pgmq queue |
| 12 | `20261112001200_realtime.sql` | broadcast triggers, realtime channel policies |
| 13 | `20261112001300_scheduling.sql` | reminders, email dispatch wake-up, pg_cron jobs |
| 14 | `20261112001400_defaults_and_grants.sql` | org defaults, privilege hardening |

Before file 11, enable **Queues** (Integrations → Queues). Before file 13, enable **Cron** and **pg_net** (Database → Extensions / Integrations) and create the Vault secrets:

```sql
select vault.create_secret('https://<your-app-url>', 'app_url');
select vault.create_secret('<same value as INTERNAL_API_SECRET>', 'internal_api_secret');
```

The files also work without those extensions (they log a notice and skip), so you can add the extensions later and re-run the final `do $$ … $$` block of file 13.

After all files:
1. Settings → API → Data API: exposed schemas = `public` only.
2. Realtime → Settings: turn off public channel access.
3. Check: `select count(*) from pg_policies where schemaname = 'public';` should return 195, and `select * from public.permissions;` should list 34 keys.
4. Generate types: `pnpm dlx supabase gen types typescript --project-id <ref> > src/lib/supabase/types.ts`.

If a file fails halfway, the SQL editor rolls back that run. Fix the issue and run the same file again. Don't skip ahead.

## Tests (no Docker)

The suites run the migrations on PGlite (Postgres compiled to WASM) with a small stub of Supabase's `auth`, `storage` and `realtime` schemas, then exercise RLS as different users.

```bash
pnpm add -D @electric-sql/pglite
node supabase/tests/run.mjs supabase/migrations supabase/tests/rbac.test.sql
node supabase/tests/run.mjs supabase/migrations supabase/tests/domains.test.sql
```

Run each suite in its own process (each has its own fixtures). A block starting `-- TEST: name` runs in its own transaction; `-- EXPECT ERROR: text` makes the block pass only if it fails with that text.

What the stub does **not** cover: Supabase's real Auth service, Storage API, Realtime server, pg_cron, pg_net, Vault and pgmq. Those are verified on the staging project.
