-- One organization per account, live progress channel, organization logos.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/tenancy.test.sql
--
-- Users: a1 super admin (owner of Acme), b1 employee of Acme, c1 client of
-- Acme, d1 owner of Beta, f1 signed-up stranger.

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
  ('00000000-0000-0000-0000-0000000000d1', 'owner@beta.com', now()),
  ('00000000-0000-0000-0000-0000000000f1', 'stranger@example.com', now());
insert into platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000a1', 'founder');
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
create or replace function public.t_org(s text default 'acme') returns uuid language sql security definer as $$
  select id from public.organizations where slug = s $$;
create or replace function public.t_role(k text, s text default 'acme') returns uuid language sql security definer as $$
  select id from public.roles where organization_id = public.t_org(s) and key = k $$;
create or replace function public.t_project() returns uuid language sql security definer as $$
  select id from public.projects where key = 'WEB' $$;
create or replace function public.t_join(u uuid, k text, s text default 'acme') returns void language plpgsql security definer as $$
declare m uuid;
begin
  insert into public.organization_memberships (organization_id, user_id) values (public.t_org(s), u) returning id into m;
  insert into public.membership_roles (membership_id, role_id, organization_id) values (m, public.t_role(k, s), public.t_org(s));
end $$;
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
select create_organization('Beta', 'beta');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join('00000000-0000-0000-0000-0000000000d1', 'owner', 'beta');
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee');
select t_join('00000000-0000-0000-0000-0000000000c1', 'client');
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'WEB', 'Website', 'private');
insert into project_members (project_id, organization_id, user_id, role)
  values (t_project(), t_org(), '00000000-0000-0000-0000-0000000000c1', 'viewer');
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: a super admin joins their first organization only
select t_assert((select count(*) from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000a1') = 1, 'one membership');
select t_assert((select organization_id from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000a1') = t_org('acme'), 'the first');

-- TEST: nobody can be added to a second organization
-- EXPECT ERROR: only one
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee', 'beta');

-- TEST: not even a client of another organization
-- EXPECT ERROR: only one
select t_join('00000000-0000-0000-0000-0000000000d1', 'client', 'acme');

-- TEST: an invitation from a second organization cannot be accepted
-- EXPECT ERROR: only one
create temp table tok as select 1 as x;
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
create temp table invite as
  select token from create_invitation(t_org('beta'), 'staff@acme.com', array[t_role('employee', 'beta')]);
grant select on invite to authenticated;
select t_as('00000000-0000-0000-0000-0000000000b1');
select accept_invitation((select token from invite));

-- TEST: after leaving, the account can join another
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-0000000000b1';
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee', 'beta');
select t_assert((select count(*) from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000b1' and status = 'active') = 1, 'moved');

-- TEST: coming back is refused while they belong elsewhere
-- EXPECT ERROR: only one
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-0000000000b1';
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee', 'beta');
update organization_memberships set status = 'active'
 where user_id = '00000000-0000-0000-0000-0000000000b1' and organization_id = t_org('acme');

-- TEST: membership of an archived organization doesn't count
update organizations set deleted_at = now() where slug = 'beta';
select t_join('00000000-0000-0000-0000-0000000000d1', 'employee', 'acme');

-- TEST: an organization isn't restored if that gives someone two
-- EXPECT ERROR: belong to another organization
update organizations set deleted_at = now() where slug = 'beta';
select t_join('00000000-0000-0000-0000-0000000000d1', 'employee', 'acme');
update organizations set deleted_at = null where slug = 'beta';

-- TEST: clients hear where tasks stand, without names
delete from realtime.sent;
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into tasks (project_id, organization_id, title, number, status_id) values (t_project(), t_org(), 'secret title', 0, null);
reset role;
select t_assert((select count(*) from realtime.sent where topic = 'progress:' || t_project() and event = 'task') = 1, 'sent');
select t_assert((select not (payload ?| array['title', 'description', 'created_by', 'user_id', 'author_id'])
  from realtime.sent where event = 'task'), 'no content or people');
select t_as('00000000-0000-0000-0000-0000000000c1');
select t_assert(private.can_join_topic('progress:' || t_project(), false), 'client listens');
select t_assert(not private.can_join_topic('progress:' || t_project(), true), 'client cannot send');
select t_assert(not private.project_topic_allowed('project:' || t_project()), 'full feed stays internal');
select t_as('00000000-0000-0000-0000-0000000000f1');
select t_assert(not private.can_join_topic('progress:' || t_project(), false), 'stranger refused');

-- TEST: a manager uploads the organization logo and saves it
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id) values ('org-logos', t_org() || '/logo.png', auth.uid()::text);
update organizations set logo_path = t_org() || '/logo.png' where id = t_org();
select t_assert((select logo_path is not null from organizations where id = t_org()), 'saved');

-- TEST: staff without org.manage cannot upload a logo
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id) values ('org-logos', t_org() || '/x.png', auth.uid()::text);

-- TEST: a logo cannot point into another organization's folder
-- EXPECT ERROR: organizations_logo_path_own_folder
update organizations set logo_path = t_org('beta') || '/logo.png' where id = t_org('acme');
