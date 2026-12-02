# TryGone OS

Next.js app on Supabase: organizations, projects, clients, messages, teams, HR and certificates.

## Run it

```bash
pnpm install
cp .env.example .env.local      # fill in Supabase and Resend keys
pnpm dev                        # http://localhost:3000
```

Database: run the files in `supabase/migrations/` in order in the Supabase SQL editor (see `supabase/README.md`).
First super admin: sign the person up in Supabase Auth, then `node scripts/grant-platform-admin.mjs you@example.com`.

## How access works

- **Super admin** (TryGone): every organization, plus `/admin`. Only super admins create organizations.
- **Companies** ask for access on the public site (`/request-access`). A super admin approves in `/admin/requests`; the requester is invited as Owner. An account belongs to one organization at most.
- **Everyone else** joins by invitation. There is no public sign-up.
- **Clients** view and comment on their projects. They never see who is working on a task, staff names, internal notes or the team chat.

Opportunities (careers, internships, programs, workshops) are created in the OS and served to the organization's websites through `/api/v1` with per-organization API keys: `docs/opportunities-api.md`.

Public pages: `/`, `/features`, `/for-clients`, `/request-access`. Certificates are verified on each organization's own website through the API. Signed-in visitors to `/` go to `/app`.

## Commands

| Command | What it does | Touches live data |
|---|---|---|
| `pnpm check` | lint, type check, database tests | no |
| `pnpm build` | production build | no |
| `pnpm check:schema` | compare the live database with the migrations | reads only |
| `pnpm backup` | export tables, accounts and files to `../backups/` | reads only |
| `E2E_ALLOW_WRITES=1 pnpm test:e2e` | browser test of a running app | **writes**, then cleans up |
| `E2E_ALLOW_WRITES=1 pnpm test:safeguards` | tries to break access rules | **writes**, then cleans up |

Point the last two at a separate test project once you have one.

CI (`.github/workflows/ci.yml`) runs the checks and the build on every pull request.

## Documentation

`docs/`: architecture, access rules (`rbac-matrix.md`), email, deployment, platform admin, certificates and member IDs (`certificates.md`), opportunities and the public API (`opportunities-api.md`), roadmap.
