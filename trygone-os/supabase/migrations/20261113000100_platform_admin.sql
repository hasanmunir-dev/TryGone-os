-- =============================================================================
-- TryGone OS — 20261113000100 Platform administration
--
-- * public.platform_admins     who may use /admin (TryGone staff). Service-role
--                              only: no client access at all.
-- * public.platform_audit_log  every platform-admin action. Append-only, even
--                              for the service role.
-- * Organization suspension    organizations.suspended_at. A suspended (or
--                              soft-deleted) organization is locked for its
--                              members at the database level: membership
--                              helpers ignore it, and a RESTRICTIVE policy on
--                              every organization-owned table hides its rows.
--
-- Platform admins do NOT bypass RLS. The app checks platform_admins on every
-- request and then performs admin work with the service role in server code,
-- writing platform_audit_log. Normal member access paths are unchanged.
--
-- Grant the first admin (SQL editor), after the person has signed up:
--   insert into public.platform_admins (user_id, note)
--   select id, 'founder' from auth.users where lower(email) = lower('you@trygone.com');
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.platform_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  granted_by  uuid references auth.users (id) on delete set null,
  note        text check (char_length(note) <= 200),
  created_at  timestamptz not null default now()
);

create table public.platform_audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid references auth.users (id) on delete set null,
  actor_email  text not null,
  action       text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),   -- e.g. organization.suspend
  target_type  text not null check (target_type in ('organization', 'user', 'membership', 'platform_admin', 'email', 'system')),
  target_id    text,
  summary      text not null check (char_length(summary) <= 500),
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index platform_audit_log_created_idx on public.platform_audit_log (created_at desc);
create index platform_audit_log_target_idx on public.platform_audit_log (target_type, target_id, created_at desc);

-- Append-only for everyone, including the service role.
create or replace function private.forbid_any_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows are append-only', tg_table_name using errcode = '42501';
end;
$$;
create trigger platform_audit_log_append_only before update or delete on public.platform_audit_log
  for each row execute function private.forbid_any_change();

alter table public.platform_admins    enable row level security;
alter table public.platform_audit_log enable row level security;
-- No policies: only the service role (which bypasses RLS) can read or write.
revoke all on public.platform_admins, public.platform_audit_log from anon, authenticated;
revoke all on sequence public.platform_audit_log_id_seq from anon, authenticated;

create or replace function private.is_platform_admin(p_user uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins
    where user_id = coalesce(p_user, (select auth.uid()))
  );
$$;

-- -----------------------------------------------------------------------------
-- Organization suspension
-- -----------------------------------------------------------------------------
alter table public.organizations
  add column suspended_at     timestamptz,
  add column suspended_reason text check (char_length(suspended_reason) <= 500);

-- Members (even owners) can't suspend, unsuspend, archive or restore.
create or replace function private.guard_organization_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if new.suspended_at is distinct from old.suspended_at
     or new.suspended_reason is distinct from old.suspended_reason
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'Only TryGone platform administrators can change an organization''s status' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger organizations_status_guard before update on public.organizations
  for each row execute function private.guard_organization_status();

-- Organizations that are locked for members. Small set; evaluated once per statement.
create or replace function private.inactive_org_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(id), '{}'::uuid[])
  from public.organizations
  where suspended_at is not null or deleted_at is not null;
$$;

-- Core membership helpers now ignore inactive organizations. Bodies are the
-- 0200 versions plus the organizations join.
create or replace function private.user_has_permission(p_user uuid, p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id and o.suspended_at is null and o.deleted_at is null
    join public.membership_roles mr on mr.membership_id = m.id
    join public.roles r on r.id = mr.role_id
    where m.organization_id = p_org
      and m.user_id = p_user
      and m.status = 'active'
      and (
        r.grants_all
        or exists (select 1 from public.role_permissions rp
                   where rp.role_id = r.id and rp.permission_key = p_permission)
      )
  );
$$;

create or replace function private.is_org_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id and o.suspended_at is null and o.deleted_at is null
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
  );
$$;

create or replace function private.my_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.suspended_at is null and o.deleted_at is null
  where m.user_id = (select auth.uid()) and m.status = 'active';
$$;

create or replace function private.orgs_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct m.organization_id
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.suspended_at is null and o.deleted_at is null
  join public.membership_roles mr on mr.membership_id = m.id
  join public.roles r on r.id = mr.role_id
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and (
      r.grants_all
      or exists (select 1 from public.role_permissions rp
                 where rp.role_id = r.id and rp.permission_key = p_permission)
    );
$$;

create or replace function public.my_organizations()
returns table (
  organization_id uuid, name text, slug text, logo_path text,
  membership_id uuid, role_keys text[], permissions text[], is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name, o.slug, o.logo_path, m.id,
         coalesce(array_agg(distinct r.key) filter (where r.key is not null), '{}'),
         case when bool_or(r.grants_all) then (select array_agg(key order by key) from public.permissions)
              else coalesce(array_agg(distinct rp.permission_key) filter (where rp.permission_key is not null), '{}') end,
         coalesce(bool_or(r.grants_all), false)
    from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id and o.deleted_at is null and o.suspended_at is null
    left join public.membership_roles mr on mr.membership_id = m.id
    left join public.roles r on r.id = mr.role_id
    left join public.role_permissions rp on rp.role_id = r.id
   where m.user_id = (select auth.uid()) and m.status = 'active'
   group by o.id, m.id
   order by o.name;
$$;

-- RESTRICTIVE lockout on every organization-owned table (ANDed with the
-- existing permissive policies). Rows without an organization are unaffected.
do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format(
      'create policy "inactive organization lockout" on public.%I as restrictive for all to authenticated
         using (organization_id is null or organization_id <> all ((select private.inactive_org_ids())::uuid[]))
         with check (organization_id is null or organization_id <> all ((select private.inactive_org_ids())::uuid[]))',
      t.relname);
  end loop;
end $$;

create policy "inactive organization lockout" on public.organizations as restrictive for all to authenticated
  using (id <> all ((select private.inactive_org_ids())::uuid[]))
  with check (id <> all ((select private.inactive_org_ids())::uuid[]));

-- Files of inactive organizations (paths start with the organization id).
create policy "inactive organization file lockout" on storage.objects as restrictive for all to authenticated
  using (
    bucket_id not in ('org-files', 'exports')
    or private.try_uuid((storage.foldername(name))[1]) is null
    or private.try_uuid((storage.foldername(name))[1]) <> all ((select private.inactive_org_ids())::uuid[])
  )
  with check (
    bucket_id not in ('org-files', 'exports')
    or private.try_uuid((storage.foldername(name))[1]) is null
    or private.try_uuid((storage.foldername(name))[1]) <> all ((select private.inactive_org_ids())::uuid[])
  );

-- Tables created by later migrations need the same lockout policy:
--   create policy "inactive organization lockout" on public.<table> as restrictive for all to authenticated
--     using (organization_id is null or organization_id <> all ((select private.inactive_org_ids())::uuid[]))
--     with check (organization_id is null or organization_id <> all ((select private.inactive_org_ids())::uuid[]));
