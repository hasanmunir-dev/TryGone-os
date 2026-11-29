-- Platform administration and organization suspension.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/platform.test.sql

-- TEST: refuse to run against a real Supabase project
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOP: local test file only.';
  end if;
end $$;

-- TEST: setup fixtures persist (committed)
update private.app_settings set open_organization_creation = true;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'member@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000c1', 'owner@other.com', now()),
  ('00000000-0000-0000-0000-0000000000d1', 'staff@trygone.com', now());
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
reset role;
select t_as('00000000-0000-0000-0000-0000000000c1');
set role authenticated;
select create_organization('Other', 'other');
reset role;
select set_config('request.jwt.claims', '', false);
-- member@acme joins Acme as employee (trusted context, as accept_invitation would)
insert into organization_memberships (organization_id, user_id)
  select id, '00000000-0000-0000-0000-0000000000b1' from organizations where slug = 'acme';
insert into membership_roles (membership_id, role_id, organization_id)
  select m.id, r.id, m.organization_id from organization_memberships m
  join roles r on r.organization_id = m.organization_id and r.key = 'employee'
  where m.user_id = '00000000-0000-0000-0000-0000000000b1';
insert into platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000d1', 'staff');
commit;

-- TEST: clients cannot read platform_admins
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select count(*) from platform_admins;

-- TEST: clients cannot write the platform audit log
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into platform_audit_log (actor_email, action, target_type, summary) values ('x', 'organization.suspend', 'organization', 'x');

-- TEST: platform audit log is append-only even for trusted code
-- EXPECT ERROR: append-only
insert into platform_audit_log (actor_email, action, target_type, summary) values ('staff@trygone.com', 'system.test', 'system', 'test');
update platform_audit_log set summary = 'tampered';

-- TEST: is_platform_admin helper
select t_assert(private.is_platform_admin('00000000-0000-0000-0000-0000000000d1'), 'staff is admin');
select t_assert(not private.is_platform_admin('00000000-0000-0000-0000-0000000000a1'), 'owner is not admin');

-- TEST: an owner cannot suspend their own organization
-- EXPECT ERROR: platform administrators
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update organizations set suspended_at = now() where slug = 'acme';

-- TEST: an owner cannot soft-delete their organization directly
-- EXPECT ERROR: platform administrators
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update organizations set deleted_at = now() where slug = 'acme';

-- TEST: before suspension, members have normal access
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from organizations) = 1, 'member sees acme');
select t_assert((select count(*) from my_organizations()) = 1, 'member has acme in switcher');
select t_assert((select count(*) from roles) = 12, 'member reads roles');

-- TEST: suspension locks members out of the organization and all its rows
update organizations set suspended_at = now(), suspended_reason = 'billing' where slug = 'acme';
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select t_assert((select count(*) from organizations where slug = 'acme') = 0, 'owner cannot see suspended org');
select t_assert((select count(*) from my_organizations() where slug = 'acme') = 0, 'not in switcher');
select t_assert((select count(*) from roles r join organizations o on false) = 0, 'sanity');
select t_assert((select count(*) from roles where organization_id = (select id from public.organizations where slug = 'other' limit 1)) = 0, 'cannot read other org roles either');
select t_assert(not exists (select 1 from organization_memberships where organization_id in (select id from public.organizations)), 'no memberships visible');
select t_assert(not private.has_permission((select id from organizations where slug = 'acme'), 'org.manage'), 'owner loses permissions');

-- TEST: suspension does not affect other organizations
update organizations set suspended_at = now() where slug = 'acme';
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from organizations) = 1, 'other owner still sees their org');
select t_assert((select count(*) from roles) = 12, 'other owner still reads their roles');
select t_assert((select is_owner from my_organizations()), 'other owner still owner');

-- TEST: suspended org rows hidden even when queried by id
update organizations set suspended_at = now() where slug = 'acme';
create temp table acme_id as select id from organizations where slug = 'acme';
grant select on acme_id to authenticated;
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from roles where organization_id = (select id from acme_id)) = 0, 'roles hidden');
select t_assert((select count(*) from organization_settings where organization_id = (select id from acme_id)) = 0, 'settings hidden');

-- TEST: suspended org: writes are refused
-- EXPECT ERROR: row-level security
update organizations set suspended_at = now() where slug = 'acme';
create temp table acme_id2 as select id from organizations where slug = 'acme';
grant select on acme_id2 to authenticated;
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into roles (organization_id, key, name) values ((select id from acme_id2), 'custom', 'Custom');

-- TEST: soft-deleted (archived) organizations are locked the same way
update organizations set deleted_at = now() where slug = 'acme';
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from organizations) = 0, 'archived org hidden');

-- TEST: reactivation restores access
update organizations set suspended_at = null, suspended_reason = null, deleted_at = null where slug = 'acme';
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from organizations) = 1, 'member sees acme again');
select t_assert((select 'employee' = any(role_keys) from my_organizations()), 'roles intact');
