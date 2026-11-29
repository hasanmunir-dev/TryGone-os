-- View-only clients, access requests, one organization per person.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/requests.test.sql
--
-- Users: a1 super admin, b1 employee, c1 client, f1 signed-up stranger,
-- f2 requester who registers later.

-- TEST: refuse to run against a real Supabase project
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOP: local test file only.';
  end if;
end $$;

-- TEST: setup fixtures persist (committed)
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'super@trygone.com', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000c1', 'client@customer.com', now()),
  ('00000000-0000-0000-0000-0000000000f1', 'stranger@example.com', now());
insert into platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000a1', 'founder');
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
create or replace function public.t_org() returns uuid language sql security definer as $$
  select id from public.organizations where slug = 'acme' $$;
create or replace function public.t_role(k text) returns uuid language sql security definer as $$
  select id from public.roles where organization_id = public.t_org() and key = k $$;
create or replace function public.t_project() returns uuid language sql security definer as $$
  select id from public.projects where key = 'WEB' $$;
create or replace function public.t_request(e text) returns uuid language sql security definer as $$
  select id from public.access_requests where email = e order by created_at desc limit 1 $$;
create or replace function public.t_join(u uuid, k text) returns void language plpgsql security definer as $$
declare m uuid;
begin
  insert into public.organization_memberships (organization_id, user_id) values (public.t_org(), u) returning id into m;
  insert into public.membership_roles (membership_id, role_id, organization_id) values (m, public.t_role(k), public.t_org());
end $$;
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee');
select t_join('00000000-0000-0000-0000-0000000000c1', 'client');
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'WEB', 'Website', 'private');
insert into project_members (project_id, organization_id, user_id, role)
  values (t_project(), t_org(), '00000000-0000-0000-0000-0000000000c1', 'member');
insert into project_role_access (project_id, organization_id, role_id, access) values (t_project(), t_org(), t_role('client'), 'member');
insert into tasks (project_id, organization_id, title, number, status_id) values (t_project(), t_org(), 'work', 0, null);
reset role;
select set_config('request.jwt.claims', '', false);
select submit_access_request('Beta Ltd', 'Bela Boss', 'BOSS@beta.com', '123', 'https://beta.com', '11-50', 'Hello');
commit;

-- TEST: every way of granting a client access gives view only
select t_assert((select role from project_members where user_id = '00000000-0000-0000-0000-0000000000c1') = 'viewer', 'seat');
select t_assert((select access from project_role_access where role_id = t_role('client')) = 'viewer', 'role grant');
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert(my_project_access(t_project()) = 'view', 'view');

-- TEST: a client comments
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into task_comments (task_id, project_id, organization_id, author_id, body)
  select id, project_id, organization_id, auth.uid(), 'ok' from tasks;
select t_assert((select count(*) from task_comments) = 1, 'commented');

-- TEST: a client cannot create tasks
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into tasks (project_id, organization_id, title, number, status_id) values (t_project(), t_org(), 'mine', 0, null);

-- TEST: becoming a client removes assignments and edit rights
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into project_members (project_id, organization_id, user_id, role)
  values (t_project(), t_org(), '00000000-0000-0000-0000-0000000000b1', 'member');
insert into task_assignees (task_id, project_id, organization_id, user_id)
  select id, project_id, organization_id, '00000000-0000-0000-0000-0000000000b1' from tasks;
select set_member_role((select id from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000b1'), t_role('client'));
select t_assert((select count(*) from task_assignees) = 0, 'unassigned');
select t_assert((select role from project_members where user_id = '00000000-0000-0000-0000-0000000000b1') = 'viewer', 'viewer');

-- TEST: a request is stored once and super admins are told
select t_assert((select email from access_requests) = 'boss@beta.com', 'lower case');
select t_assert((select count(*) from notifications where type = 'access_request.new') = 1, 'notified');
select t_assert(submit_access_request('Beta again', 'Bela Boss', 'boss@beta.com') is null, 'duplicate ignored');
select t_assert((select count(*) from access_requests) = 1, 'one row');

-- TEST: visitors cannot submit requests directly
-- EXPECT ERROR: permission denied
set local role anon;
select submit_access_request('X Co', 'Xavier', 'x@x.com');

-- TEST: users cannot read requests
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select count(*) from access_requests;

-- TEST: only super admins approve
-- EXPECT ERROR: Only super admins
select t_as('00000000-0000-0000-0000-0000000000f1');
set local role authenticated;
select approve_access_request(t_request('boss@beta.com'), 'Beta', 'beta');

-- TEST: approval creates the organization and invites the requester as owner
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
create temp table a as select * from approve_access_request(t_request('boss@beta.com'), 'Beta Ltd', 'beta');
grant select on a to authenticated;
select t_assert((select count(*) from organizations where slug = 'beta') = 1, 'created');
select t_assert((select count(*) from organization_memberships where organization_id = (select organization_id from a)) = 0, 'super admin is not a member');
reset role;
select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000f2', 'boss@beta.com', now());
select t_as('00000000-0000-0000-0000-0000000000f2');
set local role authenticated;
select accept_invitation((select token from a));
select t_assert((select is_owner from my_organizations()), 'owner');

-- TEST: one organization per person
-- EXPECT ERROR: already has an organization
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select approve_access_request(t_request('boss@beta.com'), 'Beta Ltd', 'beta');
reset role;
select set_config('request.jwt.claims', '', true);
select submit_access_request('Gamma', 'Bela Boss', 'boss@beta.com');
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select approve_access_request(t_request('boss@beta.com'), 'Gamma', 'gamma');

-- TEST: an existing owner cannot be approved for a second organization
-- EXPECT ERROR: already has an organization
update public.organizations set created_by = '00000000-0000-0000-0000-0000000000f1' where slug = 'acme';
select submit_access_request('Second', 'Stranger', 'stranger@example.com');
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select approve_access_request(t_request('stranger@example.com'), 'Second', 'second');

-- TEST: with open creation, a person still gets only one
-- EXPECT ERROR: only create one organization
update private.app_settings set open_organization_creation = true;
select t_as('00000000-0000-0000-0000-0000000000f1');
set local role authenticated;
select create_organization('First', 'first');
select create_organization('Second', 'second');

-- TEST: super admins create as many as they need
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select create_organization('Two', 'two');
select create_organization('Three', 'three');

-- TEST: declining closes the request
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select decline_access_request(t_request('boss@beta.com'), 'Not a fit');
reset role;
select t_assert((select status from access_requests where id = t_request('boss@beta.com')) = 'declined', 'declined');
