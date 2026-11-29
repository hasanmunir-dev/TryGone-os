-- Clients, super admin, project role access, invitations into projects.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/access.test.sql
--
-- Users: a1 owner, b1 employee (not on any project), c1 client (viewer on
-- SECRET), d1 super admin (member of nothing), e1 employee with project role
-- access, f1 outsider who owns another organization.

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
  ('00000000-0000-0000-0000-0000000000b1', 'staff@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000c1', 'client@customer.com', now()),
  ('00000000-0000-0000-0000-0000000000d1', 'super@trygone.com', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'dev@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000f1', 'owner@other.com', now());
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
-- Fixture lookups that bypass RLS, so tests can name rows they can't see.
create or replace function public.t_org(p text) returns uuid language sql security definer as $$
  select id from public.organizations where slug = p $$;
create or replace function public.t_role(p text) returns uuid language sql security definer as $$
  select r.id from public.roles r join public.organizations o on o.id = r.organization_id
   where o.slug = 'acme' and r.key = p $$;
create or replace function public.t_project(p text) returns uuid language sql security definer as $$
  select id from public.projects where key = p $$;
create or replace function public.t_task(p text) returns uuid language sql security definer as $$
  select id from public.tasks where title = p $$;
create or replace function public.t_thread(p text) returns uuid language sql security definer as $$
  select c.id from public.conversations c join public.projects pr on pr.id = c.project_id
   where pr.key = p and c.is_project_thread and not c.is_internal $$;
create or replace function public.t_membership(p uuid) returns uuid language sql security definer as $$
  select m.id from public.organization_memberships m join public.organizations o on o.id = m.organization_id
   where o.slug = 'acme' and m.user_id = p $$;

select t_as('00000000-0000-0000-0000-0000000000f1');
set role authenticated;
select create_organization('Other', 'other');
reset role;
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
reset role;
select set_config('request.jwt.claims', '', false);

insert into organization_memberships (organization_id, user_id)
  select t_org('acme'), u from unnest(array[
    '00000000-0000-0000-0000-0000000000b1'::uuid,
    '00000000-0000-0000-0000-0000000000e1'::uuid]) u;
insert into membership_roles (membership_id, role_id, organization_id)
  select t_membership('00000000-0000-0000-0000-0000000000b1'), t_role('employee'), t_org('acme');
insert into membership_roles (membership_id, role_id, organization_id)
  select t_membership('00000000-0000-0000-0000-0000000000e1'), t_role('intern'), t_org('acme');
insert into platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000d1', 'staff');

-- Owner creates two projects: one open to the organization, one private.
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org('acme'), 'OPEN', 'Open work', 'organization');
insert into projects (organization_id, key, name, visibility) values (t_org('acme'), 'SECRET', 'Client work', 'private');
insert into tasks (project_id, organization_id, title, number, status_id)
  values (t_project('OPEN'), t_org('acme'), 'internal task', 0, null);
insert into tasks (project_id, organization_id, title, number, status_id)
  values (t_project('SECRET'), t_org('acme'), 'client task', 0, null);
insert into departments (organization_id, name, slug) values (t_org('acme'), 'Engineering', 'engineering');
insert into teams (organization_id, name, slug) values (t_org('acme'), 'Core', 'core');
insert into conversations (organization_id, kind, name, slug, is_private)
  values (t_org('acme'), 'channel', 'general', 'general', false);
insert into messages (conversation_id, organization_id, body)
  select id, organization_id, 'internal only' from conversations where slug = 'general';

-- Invite the client into SECRET as a viewer, then accept.
create temp table tok as select * from create_invitation(t_org('acme'), 'client@customer.com', array[t_role('client')]);
grant select on tok to authenticated;
select set_invitation_projects((select invitation_id from tok), array[t_project('SECRET')], 'viewer');
select t_as('00000000-0000-0000-0000-0000000000c1');
select accept_invitation((select token from tok));
reset role;
drop table tok;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: every organization has a Client role without permissions
select t_assert((select count(*) from roles where key = 'client' and is_external) = 2, 'client role per org');
select t_assert((select count(*) from role_permissions where role_id = t_role('client')) = 0, 'no permissions');

-- TEST: client roles cannot be given permissions
-- EXPECT ERROR: cannot hold organization permissions
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into role_permissions (role_id, organization_id, permission_key) values (t_role('client'), t_org('acme'), 'projects.view_all');

-- TEST: roles cannot be flipped between internal and external
-- EXPECT ERROR: flags cannot be changed
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update roles set is_external = false where id = t_role('client');

-- TEST: accepted invitation put the client on the project
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from project_members) >= 1, 'client has a seat');
select t_assert(my_project_access(t_project('SECRET')) = 'view', 'viewer access');
select t_assert(my_project_access(t_project('OPEN')) is null, 'no access to org-visible project');

-- TEST: client sees only their project and its work
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select array_agg(key) from projects) = array['SECRET'], 'one project');
select t_assert((select array_agg(title) from tasks) = array['client task'], 'one task');
select t_assert((select count(*) from organizations) = 1, 'sees own org row');
select t_assert((select count(*) from conversations) = 1, 'only the project thread');
select t_assert((select count(*) from messages) = 0, 'no public channel messages');

-- TEST: client cannot read the organization directory or internal records
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from organization_memberships) = 1, 'only own membership');
select t_assert((select count(*) from membership_roles) = 0, 'no role assignments');
select t_assert((select count(*) from roles) = 0, 'no roles');
select t_assert((select count(*) from departments) = 0, 'no departments');
select t_assert((select count(*) from teams) = 0, 'no teams');
select t_assert((select count(*) from organization_settings) = 0, 'no settings');
select t_assert((select count(*) from organization_invitations) = 0, 'no invitations');
select t_assert((select count(*) from leave_types) = 0, 'no HR config');
select t_assert((select count(*) from expense_categories) = 0, 'no finance config');
select t_assert((select count(*) from profiles) = 1, 'only self: staff are hidden');

-- TEST: no organization table leaks anything unexpected to a client
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
do $$
declare t record; n bigint;
begin
  for t in
    select c.relname from pg_class c
      join pg_namespace ns on ns.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped
     where ns.nspname = 'public' and c.relkind = 'r'
       and c.relname not in ('organization_memberships', 'projects', 'project_members', 'task_statuses', 'tasks',
                             'task_activity', 'conversations', 'notifications')
       and has_table_privilege('authenticated', c.oid, 'select')
  loop
    execute format('select count(*) from public.%I', t.relname) into n;
    if n <> 0 then raise exception 'ASSERT FAILED: client can read % rows of %', n, t.relname; end if;
  end loop;
end $$;

-- TEST: viewer client can comment
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into task_comments (task_id, project_id, organization_id, author_id, body)
  values (t_task('client task'), t_project('SECRET'), t_org('acme'), auth.uid(), 'looks good');
select t_assert((select count(*) from task_comments) = 1, 'comment saved');

-- TEST: viewer client cannot create tasks
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into tasks (project_id, organization_id, title, number, status_id)
  values (t_project('SECRET'), t_org('acme'), 'nope', 0, null);

-- TEST: viewer client cannot change tasks
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
with u as (update tasks set title = 'hacked' returning 1) select t_assert((select count(*) from u) = 0, 'nothing updated');

-- TEST: client cannot comment on a project they are not on
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into task_comments (task_id, project_id, organization_id, author_id, body)
  values (t_task('internal task'), t_project('OPEN'), t_org('acme'), auth.uid(), 'intrusion');

-- TEST: client cannot add themselves to a project
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into project_members (project_id, organization_id, user_id) values (t_project('OPEN'), t_org('acme'), auth.uid());

-- TEST: client cannot create a project
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into projects (organization_id, key, name) values (t_org('acme'), 'MINE', 'Mine');

-- TEST: client cannot invite
-- EXPECT ERROR: permission to invite
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select create_invitation(t_org('acme'), 'friend@customer.com', array[t_role('client')]);

-- TEST: client cannot start a direct message with staff
-- EXPECT ERROR: Not a member
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select get_or_create_direct_conversation(t_org('acme'), '00000000-0000-0000-0000-0000000000b1');

-- TEST: client and team talk in the project thread
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into messages (conversation_id, organization_id, body) values (t_thread('SECRET'), t_org('acme'), 'hello team');
select t_as('00000000-0000-0000-0000-0000000000a1');
select t_assert((select count(*) from messages where conversation_id = t_thread('SECRET')) = 1, 'owner reads it');
insert into messages (conversation_id, organization_id, body) values (t_thread('SECRET'), t_org('acme'), 'hi!');
select t_as('00000000-0000-0000-0000-0000000000c1');
select t_assert((select count(*) from messages) = 2, 'client reads the reply');

-- TEST: employees without access cannot read a private project thread
insert into messages (conversation_id, organization_id, body) values (t_thread('SECRET'), t_org('acme'), 'private');
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from messages where conversation_id = t_thread('SECRET')) = 0, 'hidden');

-- TEST: employees without access cannot post in a private project thread
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into messages (conversation_id, organization_id, body) values (t_thread('SECRET'), t_org('acme'), 'intrusion');

-- TEST: mentions of people without access are dropped
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into task_comments (task_id, project_id, organization_id, author_id, body, mentioned_user_ids)
  values (t_task('internal task'), t_project('OPEN'), t_org('acme'), auth.uid(), '@client',
          array['00000000-0000-0000-0000-0000000000c1'::uuid]);
select t_assert((select cardinality(mentioned_user_ids) from task_comments) = 0, 'mention removed');

-- TEST: a client cannot be assigned to a project they are not on
-- EXPECT ERROR: Clients cannot be assigned
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into task_assignees (task_id, project_id, organization_id, user_id)
  values (t_task('internal task'), t_project('OPEN'), t_org('acme'), '00000000-0000-0000-0000-0000000000c1');

-- TEST: a client on the project cannot be assigned either
-- EXPECT ERROR: Clients cannot be assigned
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into task_assignees (task_id, project_id, organization_id, user_id)
  values (t_task('client task'), t_project('SECRET'), t_org('acme'), '00000000-0000-0000-0000-0000000000c1');

-- TEST: a client cannot be made project lead
-- EXPECT ERROR: cannot lead a project
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update project_members set role = 'lead' where user_id = '00000000-0000-0000-0000-0000000000c1';

-- TEST: a client's access is always view only
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update project_members set role = 'member' where user_id = '00000000-0000-0000-0000-0000000000c1';
select t_as('00000000-0000-0000-0000-0000000000c1');
select t_assert(my_project_access(t_project('SECRET')) = 'view', 'still view');
with u as (update projects set name = 'taken over' returning 1) select t_assert((select count(*) from u) = 0, 'cannot manage');
with u as (update tasks set title = 'taken over' returning 1) select t_assert((select count(*) from u) = 0, 'cannot edit');

-- TEST: project people lists only the people on the project
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from project_people(t_project('SECRET'))) = 1, 'only the client, no staff');
select t_assert((select count(*) from project_people(t_project('OPEN'))) = 0, 'nothing for other projects');

-- TEST: granting a role gives every holder access
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
select t_assert(my_project_access(t_project('SECRET')) is null, 'no access yet');
select t_as('00000000-0000-0000-0000-0000000000a1');
insert into project_role_access (project_id, organization_id, role_id, access)
  values (t_project('SECRET'), t_org('acme'), t_role('intern'), 'member');
select t_as('00000000-0000-0000-0000-0000000000e1');
select t_assert(my_project_access(t_project('SECRET')) = 'write', 'role grants write');
select t_assert((select count(*) from project_people(t_project('SECRET'))) = 3, 'listed');

-- TEST: role access cannot grant project lead
-- EXPECT ERROR: check constraint
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into project_role_access (project_id, organization_id, role_id, access)
  values (t_project('SECRET'), t_org('acme'), t_role('intern'), 'lead');

-- TEST: non-managers cannot grant role access
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into project_role_access (project_id, organization_id, role_id, access)
  values (t_project('OPEN'), t_org('acme'), t_role('employee'), 'member');

-- TEST: super admin has full access without a membership
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select t_assert((select count(*) from organizations) = 2, 'sees every organization');
select t_assert((select count(*) from projects) = 2, 'sees every project');
select t_assert(my_project_access(t_project('SECRET')) = 'manage', 'manages projects');
select t_assert((select count(*) from organization_memberships) >= 4, 'reads members');
insert into projects (organization_id, key, name) values (t_org('other'), 'SUP', 'From support');
select create_invitation(t_org('acme'), 'new@acme.com', array[t_role('admin')]);
select t_assert((select count(*) from organization_invitations where email = 'new@acme.com') = 1, 'can invite');

-- TEST: super admin can change an owner's role only while another owner remains
-- EXPECT ERROR: at least one active owner
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000a1'), t_role('employee'));

-- TEST: super admin does not see private direct messages
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
create temp table dm as select get_or_create_direct_conversation(t_org('acme'), '00000000-0000-0000-0000-0000000000b1') as id;
grant select on dm to authenticated;
insert into messages (conversation_id, organization_id, body) values ((select id from dm), t_org('acme'), 'dm');
select t_as('00000000-0000-0000-0000-0000000000d1');
select t_assert((select count(*) from messages where body = 'dm') = 0, 'dm stays private');

-- TEST: suspended organizations stay locked for super admins inside the workspace
update organizations set suspended_at = now() where slug = 'acme';
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select t_assert((select count(*) from projects where organization_id = t_org('acme')) = 0, 'locked');

-- TEST: changing a member to client cuts organization access
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000b1'), t_role('client'));
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert((select count(*) from departments) = 0, 'directory gone');
select t_assert((select count(*) from projects) = 0, 'org-visible project gone');
select t_assert((select count(*) from messages) = 0, 'old conversations gone');

-- TEST: a member cannot change roles
-- EXPECT ERROR: permission to change roles
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000e1'), t_role('admin'));

-- TEST: the last owner cannot demote themselves
-- EXPECT ERROR: at least one active owner
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000a1'), t_role('admin'));

-- TEST: removal clears roles and seats; re-inviting grants only the new role
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000e1'), t_role('admin'));
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-0000000000e1';
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-0000000000c1';
select t_assert((select count(*) from project_members where user_id = '00000000-0000-0000-0000-0000000000c1') = 0, 'seat gone');
create temp table tok as select * from create_invitation(t_org('acme'), 'dev@acme.com', array[t_role('client')]);
grant select on tok to authenticated;
select t_as('00000000-0000-0000-0000-0000000000e1');
select accept_invitation((select token from tok));
select t_assert((select role_keys = array['client'] from my_organizations()), 'only the client role');
select t_assert((select count(*) from departments) = 0, 'no old access');

-- TEST: removed client loses the project
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-0000000000c1';
select t_as('00000000-0000-0000-0000-0000000000c1');
select t_assert((select count(*) from projects) = 0, 'no projects');
select t_assert((select count(*) from messages) = 0, 'no messages');

-- TEST: inviters can only add people to projects they manage
-- EXPECT ERROR: projects you manage
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select set_member_role(t_membership('00000000-0000-0000-0000-0000000000b1'), t_role('hr_manager'));
select t_as('00000000-0000-0000-0000-0000000000b1');
create temp table tok as select * from create_invitation(t_org('acme'), 'x@customer.com', array[t_role('client')]);
grant select on tok to authenticated;
select set_invitation_projects((select invitation_id from tok), array[t_project('SECRET')], 'viewer');

-- TEST: users cannot create or convert project threads
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into conversations (organization_id, kind, project_id, is_project_thread)
  values (t_org('acme'), 'group', t_project('OPEN'), true);
select t_assert((select count(*) from conversations where project_id = t_project('OPEN') and is_project_thread) = 2, 'flag ignored');

-- TEST: project threads cannot be moved to another project
-- EXPECT ERROR: cannot be moved
insert into conversation_members (conversation_id, organization_id, user_id, role)
  values (t_thread('SECRET'), t_org('acme'), '00000000-0000-0000-0000-0000000000a1', 'owner');
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update conversations set project_id = null where id = t_thread('SECRET');

-- TEST: deleting a project removes its thread
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
delete from projects where key = 'OPEN';
select t_assert((select count(*) from conversations where is_project_thread) = 2, 'only the other project''s threads left');

-- TEST: new tables are closed to anonymous users
-- EXPECT ERROR: permission denied
set local role anon;
select count(*) from public.project_role_access;
