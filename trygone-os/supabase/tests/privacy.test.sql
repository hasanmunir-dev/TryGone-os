-- Administrator control and client privacy.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/privacy.test.sql
--
-- Users: a1 owner, b1 employee, c1 client (member on WEB), c2 second client on
-- WEB, c3 client on another project, e1 administrator.

-- TEST: refuse to run against a real Supabase project
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOP: local test file only.';
  end if;
end $$;

-- TEST: setup fixtures persist (committed)
update private.app_settings set open_organization_creation = true;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.com', now(), '{"full_name":"Olivia Owner"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@acme.com', now(), '{"full_name":"Sam Staff"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'client@customer.com', now(), '{"full_name":"Clara Client"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'colleague@customer.com', now(), '{"full_name":"Cody Client"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'other@rival.com', now(), '{"full_name":"Rita Rival"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'admin@acme.com', now(), '{"full_name":"Ada Admin"}');
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
create or replace function public.t_org() returns uuid language sql security definer as $$
  select id from public.organizations where slug = 'acme' $$;
create or replace function public.t_role(p text) returns uuid language sql security definer as $$
  select id from public.roles where organization_id = public.t_org() and key = p $$;
create or replace function public.t_project(p text) returns uuid language sql security definer as $$
  select id from public.projects where key = p $$;
create or replace function public.t_task() returns uuid language sql security definer as $$
  select id from public.tasks where title = 'visible work' $$;
create or replace function public.t_membership(p uuid) returns uuid language sql security definer as $$
  select id from public.organization_memberships where organization_id = public.t_org() and user_id = p $$;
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
select t_join('00000000-0000-0000-0000-0000000000c2', 'client');
select t_join('00000000-0000-0000-0000-0000000000c3', 'client');
select t_join('00000000-0000-0000-0000-0000000000e1', 'admin');

select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'WEB', 'Website', 'private');
insert into projects (organization_id, key, name, visibility) values (t_org(), 'RIV', 'Rival', 'private');
insert into project_members (project_id, organization_id, user_id, role)
  select t_project('WEB'), t_org(), u, r::project_role from (values
    ('00000000-0000-0000-0000-0000000000b1'::uuid, 'member'),
    ('00000000-0000-0000-0000-0000000000c1'::uuid, 'member'),
    ('00000000-0000-0000-0000-0000000000c2'::uuid, 'viewer')) v(u, r);
insert into project_members (project_id, organization_id, user_id, role)
  values (t_project('RIV'), t_org(), '00000000-0000-0000-0000-0000000000c3', 'viewer');
insert into tasks (project_id, organization_id, title, number, status_id)
  values (t_project('WEB'), t_org(), 'visible work', 0, null);
insert into task_assignees (task_id, project_id, organization_id, user_id)
  values (t_task(), t_project('WEB'), t_org(), '00000000-0000-0000-0000-0000000000b1');
select t_as('00000000-0000-0000-0000-0000000000b1');
insert into task_comments (task_id, project_id, organization_id, author_id, body, mentioned_user_ids)
  values (t_task(), t_project('WEB'), t_org(), auth.uid(), 'please review',
          array['00000000-0000-0000-0000-0000000000c1'::uuid]);
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: administrators hold every permission
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
select t_assert((select cardinality(permissions) from my_organizations()) = (select count(*) from permissions), 'all');
select t_assert((select count(*) from expense_categories) > 0, 'finance setup visible');

-- TEST: an administrator cannot change the owner
-- EXPECT ERROR: permissions you do not hold
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000a1'), t_role('employee'));

-- TEST: an administrator cannot make themselves owner
-- EXPECT ERROR: permissions you do not hold
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000e1'), t_role('owner'));

-- TEST: the administrator role cannot be weakened
-- EXPECT ERROR: always has full access
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
delete from role_permissions where role_id = t_role('admin') and permission_key = 'finance.view';

-- TEST: the administrator role cannot be edited in the role editor
-- EXPECT ERROR: cannot be edited
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select save_role(t_org(), t_role('admin'), 'Weak', '', array[]::text[]);

-- TEST: permissions added later reach administrators
insert into permissions (key, domain, description) values ('test.new', 'test', 'New');
select t_assert(exists (select 1 from role_permissions where role_id = t_role('admin') and permission_key = 'test.new'), 'granted');

-- TEST: a client sees the work but no staff
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from tasks) = 1, 'sees the task');
select t_assert((select count(*) from task_statuses) = 6, 'sees the workflow');
select t_assert((select count(*) from task_comments) = 1, 'sees the comment');
select t_assert((select count(*) from task_assignees) = 0, 'no assignees');
select t_assert((select count(*) from task_activity) = 0, 'no activity');
select t_assert((select array_agg(full_name order by full_name) from profiles) = array['Clara Client', 'Cody Client'], 'only clients');
select t_assert((select count(*) from project_members) = 2, 'only client seats');
select t_assert((select count(*) from project_people(t_project('WEB'))) = 2, 'people lists clients only');
select t_assert((select count(*) from project_role_access) = 0, 'no role grants');

-- TEST: a client cannot look staff up by id
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from profiles where id = '00000000-0000-0000-0000-0000000000b1') = 0, 'hidden');

-- TEST: notifications to a client do not name the person
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from notifications where type like '%mentioned') = 1, 'mentioned');
select t_assert((select count(actor_id) from notifications) = 0, 'no actor');
select t_assert(not exists (select 1 from notifications where title || ' ' || coalesce(body, '') ~* 'staff@|owner@|admin@|Olivia|Sam Staff|Ada Admin'), 'no staff names');
reset role;
select t_assert((select variables ->> 'actor_name' from email_outbox where to_email = 'client@customer.com') = 'Acme team', 'team name');

-- TEST: a client cannot assign people
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into task_assignees (task_id, project_id, organization_id, user_id)
  values (t_task(), t_project('WEB'), t_org(), '00000000-0000-0000-0000-0000000000b1');

-- TEST: staff cannot assign a client
-- EXPECT ERROR: Clients cannot be assigned
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into task_assignees (task_id, project_id, organization_id, user_id)
  values (t_task(), t_project('WEB'), t_org(), '00000000-0000-0000-0000-0000000000c1');

-- TEST: staff cannot direct message a client
-- EXPECT ERROR: project discussion
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select get_or_create_direct_conversation(t_org(), '00000000-0000-0000-0000-0000000000c1');

-- TEST: staff cannot add a client to a channel
-- EXPECT ERROR: project discussion
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into conversations (organization_id, kind, name, slug, is_private, created_by) values (t_org(), 'channel', 'x', 'x', true, auth.uid());
insert into conversation_members (conversation_id, organization_id, user_id)
  select id, organization_id, '00000000-0000-0000-0000-0000000000c1' from conversations where slug = 'x';

-- TEST: staff still see everyone on the project
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from project_people(t_project('WEB'))) = 4, 'all four');
select t_assert((select count(*) from task_assignees) = 1, 'sees assignee');
select t_assert((select count(*) from task_activity) > 0, 'sees activity');

-- TEST: a client invitation names the organization
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
create temp table tok as select * from create_invitation(t_org(), 'new@customer.com', array[t_role('client')]);
select t_assert((select get_invitation(token) ->> 'invited_by_name' from tok) = 'Acme', 'organization name');

-- TEST: the project feed is closed to clients
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert(not private.project_topic_allowed('project:' || t_project('WEB')), 'client refused');
select t_assert(private.project_topic_allowed('conversation:' || t_project('WEB')), 'other topics unaffected');
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert(private.project_topic_allowed('project:' || t_project('WEB')), 'staff allowed');

-- TEST: the schema check is closed to users
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select count(*) from public.schema_fingerprint();
