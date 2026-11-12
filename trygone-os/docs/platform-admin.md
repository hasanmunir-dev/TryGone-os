# TryGone OS — Platform administration

Platform admins are TryGone staff who manage the whole application at `/admin`. This role is separate from organization roles: being an Owner of an organization gives no platform access, and being a platform admin gives no membership in any organization.

## What a platform admin can do

| Area | Actions |
|---|---|
| Overview | Counts of organizations, users and memberships; email health; recent admin activity |
| Organizations | Search and filter; rename; **suspend** (with a reason) / reactivate; **archive** (soft delete, typed confirmation) / restore; add an existing account as a member with any role; change a member's role; remove a member |
| Users | Search; account details (sign-up, last sign-in, confirmation, sign-in methods, memberships); send a password reset; **block** / unblock sign-in; grant / remove platform admin |
| Email | Outbox counts, failed emails with errors, deliveries across all organizations; re-queue failed; run the dispatcher now |
| Audit log | Every admin action, filterable, append-only |

## How it is secured

- **Who:** `public.platform_admins`. RLS on, no policies, privileges revoked from `anon`/`authenticated`: only the service role can read or write it.
- **Checks:** every `/admin` page and every admin Server Action reads `platform_admins` fresh (never cached) via `requirePlatformAdmin()` / `assertPlatformAdmin()` (`src/lib/platform/admin.ts`). Non-admins get a 404, so the area doesn't advertise itself.
- **No RLS bypass for people:** admins never get broader database rights as themselves. After the check, server code uses the service role.
- **Audit:** `public.platform_audit_log` records actor, action, target, summary and details (e.g. the suspension reason). A trigger blocks updates and deletes for everyone, including the service role.
- **Guardrails:** the last organization owner can't be demoted or removed; there is always at least one platform admin; an admin can't block themselves or another admin.

## Suspension and archiving

`organizations.suspended_at` / `deleted_at` lock an organization **in the database**:

- the membership helpers (`my_org_ids`, `orgs_with_permission`, `user_has_permission`, `is_org_member`, `my_organizations`) ignore inactive organizations;
- a **restrictive** RLS policy, "inactive organization lockout", on every table with `organization_id` hides and blocks rows of inactive organizations, and a matching policy covers `org-files` / `exports` storage paths;
- members (even owners) can't change these columns (`organizations_status_guard`).

Nothing is deleted. Reactivating or restoring gives access back immediately.

**New tables:** any later migration that adds an organization-owned table must also add the lockout policy (the SQL is at the end of `20261113000100_platform_admin.sql`).

## Granting the first admin

After applying the migration, with the person already signed up:

```bash
node scripts/grant-platform-admin.mjs you@trygone.com "founder"
node scripts/grant-platform-admin.mjs --list
```

Or in the SQL editor:

```sql
insert into public.platform_admins (user_id, note)
select id, 'founder' from auth.users where lower(email) = lower('you@trygone.com');
```

After that, admins grant and remove each other in **/admin → Users**. The "Platform admin" link appears in the user menu within a minute; `/admin` itself works immediately.

## Not included (on purpose)

- **Impersonating users:** risky and easy to abuse; add it only with explicit consent flows and banners.
- **Hard-deleting organizations or users:** archive / block instead. Permanent deletion should be a reviewed, scripted operation.
