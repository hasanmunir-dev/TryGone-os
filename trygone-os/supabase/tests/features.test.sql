-- Files, messages, teams, role editor and HR rules.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/features.test.sql
--
-- Users: a1 owner, b1 employee, c1 client (viewer on SECRET), d1 super admin
-- (member of nothing), e1 HR manager.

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
  ('00000000-0000-0000-0000-0000000000e1', 'hr@acme.com', now());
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
create or replace function public.t_task(p text) returns uuid language sql security definer as $$
  select id from public.tasks where title = p $$;
create or replace function public.t_thread() returns uuid language sql security definer as $$
  select c.id from public.conversations c join public.projects p on p.id = c.project_id
   where c.is_project_thread and not c.is_internal and p.key = 'SECRET' $$;
create or replace function public.t_file(p_scope text, p_id uuid, p_name text) returns text language sql security definer as $$
  select public.t_org() || '/' || p_scope || '/' || p_id || '/' || p_name $$;
create or replace function public.t_monday() returns date language sql as $$
  select current_date + (8 - extract(isodow from current_date))::int $$;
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
select t_join('00000000-0000-0000-0000-0000000000e1', 'hr_manager');
insert into platform_admins (user_id, note) values ('00000000-0000-0000-0000-0000000000d1', 'staff');

select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'SECRET', 'Client work', 'private');
insert into projects (organization_id, key, name, visibility) values (t_org(), 'HIDDEN', 'Hidden work', 'private');
insert into project_members (project_id, organization_id, user_id, role)
  select id, organization_id, '00000000-0000-0000-0000-0000000000c1', 'viewer' from projects where key = 'SECRET';
insert into tasks (project_id, organization_id, title, number, status_id)
  select id, organization_id, 'client task', 0, null from projects where key = 'SECRET';
insert into tasks (project_id, organization_id, title, number, status_id)
  select id, organization_id, 'hidden task', 0, null from projects where key = 'HIDDEN';
delete from conversations where project_id = (select id from projects where key = 'HIDDEN');  -- no effect (not allowed)
reset role;
-- the owner uploads a file to the client task
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into storage.objects (bucket_id, name, owner_id)
  values ('org-files', t_file('tasks', t_task('client task'), 'spec.pdf'), auth.uid()::text);
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: a client reads files on their project's tasks
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from storage.objects) = 1, 'sees the spec');

-- TEST: a client cannot upload to a task
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id)
  values ('org-files', t_file('tasks', t_task('client task'), 'mine.png'), auth.uid()::text);

-- TEST: a client cannot add a task attachment record
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into task_attachments (task_id, project_id, organization_id, storage_path, file_name, uploaded_by)
  select id, project_id, organization_id, t_file('tasks', id, 'mine.png'), 'mine.png', auth.uid()
    from tasks where title = 'client task';

-- TEST: staff upload and delete their own task files
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id)
  values ('org-files', t_file('tasks', t_task('client task'), 'mine.png'), auth.uid()::text);
insert into task_attachments (task_id, project_id, organization_id, storage_path, file_name, uploaded_by)
  select id, project_id, organization_id, t_file('tasks', id, 'mine.png'), 'mine.png', auth.uid()
    from tasks where title = 'client task';
select t_assert((select count(*) from task_attachments) = 1, 'attachment saved');
with d as (delete from storage.objects where name like '%/mine.png' returning 1)
  select t_assert((select count(*) from d) = 1, 'can delete own file');

-- TEST: a client cannot delete or overwrite someone else's file
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
with d as (delete from storage.objects returning 1) select t_assert((select count(*) from d) = 0, 'nothing deleted');
with u as (update storage.objects set metadata = '{}' returning 1) select t_assert((select count(*) from u) = 0, 'nothing changed');

-- TEST: the project lead can delete any file on the project
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
with d as (delete from storage.objects returning 1) select t_assert((select count(*) from d) = 1, 'lead deletes');

-- TEST: a client cannot upload to a task they cannot see
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id)
  values ('org-files', t_file('tasks', t_task('hidden task'), 'x.txt'), auth.uid()::text);

-- TEST: a client cannot reach organization files
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into storage.objects (bucket_id, name, owner_id)
  values ('org-files', t_org() || '/org/logo/x.png', auth.uid()::text);

-- TEST: an attachment cannot point at another task's folder
-- EXPECT ERROR: right folder
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into task_attachments (task_id, project_id, organization_id, storage_path, file_name, uploaded_by)
  select id, project_id, organization_id, t_file('tasks', t_task('hidden task'), 'x'), 'x', auth.uid()
    from tasks where title = 'client task';

-- TEST: message attachments belong to your own message
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into messages (conversation_id, organization_id, body) values (t_thread(), t_org(), 'see file');
insert into message_attachments (message_id, conversation_id, organization_id, storage_path, file_name)
  select id, conversation_id, organization_id, t_file('conversations', conversation_id, 'a.txt'), 'a.txt' from messages;
select t_assert((select count(*) from message_attachments) = 1, 'attached');

-- TEST: you cannot attach files to someone else's message
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into messages (conversation_id, organization_id, body) values (t_thread(), t_org(), 'owner message');
select t_as('00000000-0000-0000-0000-0000000000c1');
insert into message_attachments (message_id, conversation_id, organization_id, storage_path, file_name)
  select id, conversation_id, organization_id, t_file('conversations', conversation_id, 'b.txt'), 'b.txt' from messages;

-- TEST: direct messages notify once until read
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
create temp table dm as select get_or_create_direct_conversation(t_org(), '00000000-0000-0000-0000-0000000000b1') as id;
grant select on dm to authenticated;
insert into messages (conversation_id, organization_id, body) values ((select id from dm), t_org(), 'one');
insert into messages (conversation_id, organization_id, body) values ((select id from dm), t_org(), 'two');
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert((select count(*) from notifications where type = 'message.direct') = 1, 'one notification');
select t_assert((select count(*) from messages where conversation_id = (select id from dm)) = 2, 'colleague reads the dm');
insert into messages (conversation_id, organization_id, body) values ((select id from dm), t_org(), 'reply');

-- TEST: a super admin can create a channel without being a member
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
insert into conversations (organization_id, kind, name, slug, is_private) values (t_org(), 'channel', 'news', 'news', false);
select t_assert((select count(*) from conversations where slug = 'news') = 1, 'created');

-- TEST: clients cannot create channels or groups
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into conversations (organization_id, kind, name, created_by) values (t_org(), 'group', 'mine', auth.uid());

-- TEST: teams: managers add staff, and the team opens its projects
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into teams (organization_id, name, slug) values (t_org(), 'Core', 'core');
insert into team_members (team_id, organization_id, user_id)
  select id, organization_id, '00000000-0000-0000-0000-0000000000b1' from teams;
update projects set team_id = (select id from teams) where key = 'HIDDEN';
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert((select count(*) from projects where key = 'HIDDEN') = 1, 'team member sees project');

-- TEST: clients cannot join teams
-- EXPECT ERROR: Clients cannot join teams
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into teams (organization_id, name, slug) values (t_org(), 'Core', 'core');
insert into team_members (team_id, organization_id, user_id)
  select id, organization_id, '00000000-0000-0000-0000-0000000000c1' from teams;

-- TEST: role editor: create, change and delete a custom role
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
create temp table r as select save_role(t_org(), null, 'Team Lead', 'Leads a squad', array['teams.manage', 'projects.create']) as id;
select t_assert((select key from roles where id = (select id from r)) = 'team_lead', 'key from name');
select t_assert((select count(*) from role_permissions where role_id = (select id from r)) = 2, 'two permissions');
select save_role(t_org(), (select id from r), 'Squad lead', '', array['teams.manage']);
select t_assert((select count(*) from role_permissions where role_id = (select id from r)) = 1, 'one permission');
select delete_role((select id from r));
select t_assert((select count(*) from roles where key = 'team_lead') = 0, 'deleted');

-- TEST: role editor: cannot add a permission you do not hold
-- EXPECT ERROR: do not hold
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
create temp table r as select save_role(t_org(), null, 'People ops', '', array['roles.manage', 'roles.assign']) as id;
grant select on r to authenticated;
select set_member_role((select id from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000b1'), (select id from r));
select t_as('00000000-0000-0000-0000-0000000000b1');
select save_role(t_org(), null, 'Money', '', array['finance.manage']);

-- TEST: role editor: employees cannot create roles
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select save_role(t_org(), null, 'Sneaky', '', array[]::text[]);

-- TEST: role editor: the owner role cannot be edited
-- EXPECT ERROR: cannot be edited
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select save_role(t_org(), t_role('owner'), 'Boss', '', array[]::text[]);

-- TEST: role editor: a role in use cannot be deleted
-- EXPECT ERROR: People still have this role
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
create temp table r as select save_role(t_org(), null, 'Temp', '', array[]::text[]) as id;
select set_member_role((select id from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000b1'), (select id from r));
select delete_role((select id from r));

-- TEST: attendance times are set by the server
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into attendance (organization_id, check_in_at, check_out_at) values (t_org(), now() - interval '9 hours', now());
select t_assert((select check_in_at = now() and check_out_at is null from attendance), 'server time');
update attendance set check_in_at = now() - interval '9 hours', check_out_at = now() + interval '3 hours';
select t_assert((select check_in_at = now() and check_out_at = now() from attendance), 'still server time');

-- TEST: leave days are counted by the database
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday() + 6, 0.5 from leave_types where code = 'annual';
select t_assert((select days from leave_requests) = 5, 'five weekdays');

-- TEST: holidays are not counted
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
insert into holidays (organization_id, holiday_date, name) values (t_org(), t_monday() + 1, 'Holiday');
select t_as('00000000-0000-0000-0000-0000000000b1');
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday() + 2, 9 from leave_types where code = 'annual';
select t_assert((select days from leave_requests) = 2, 'holiday skipped');

-- TEST: overlapping leave is refused
-- EXPECT ERROR: already have leave
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday() + 2, 1 from leave_types where code = 'annual';
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday() + 2, t_monday() + 3, 1 from leave_types where code = 'sick';

-- TEST: a weekend-only request is refused
-- EXPECT ERROR: weekends or holidays
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday() + 5, t_monday() + 6, 1 from leave_types where code = 'annual';

-- TEST: a requester can cancel pending leave
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday(), 1 from leave_types where code = 'annual';
update leave_requests set status = 'cancelled';
select t_assert((select status from leave_requests) = 'cancelled', 'cancelled');

-- TEST: performance review flow
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
insert into performance_reviews (organization_id, reviewee_id, reviewer_id, cycle, status)
  values (t_org(), '00000000-0000-0000-0000-0000000000b1', auth.uid(), '2026-H2', 'self_review');
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert((select count(*) from notifications where type = 'review.self_review') = 1, 'asked');
update performance_reviews set self_assessment = 'Shipped a lot';
select t_as('00000000-0000-0000-0000-0000000000e1');
update performance_reviews set status = 'manager_review';
update performance_reviews set manager_assessment = 'Agreed', rating = 4;
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert((select count(*) from performance_reviews) = 0, 'draft hidden from the employee');
select t_as('00000000-0000-0000-0000-0000000000e1');
update performance_reviews set status = 'shared';
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert((select rating from performance_reviews) = 4, 'shared');

-- TEST: no assessment while the self review is open
-- EXPECT ERROR: after the self review
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
insert into performance_reviews (organization_id, reviewee_id, reviewer_id, cycle, status, manager_assessment)
  values (t_org(), '00000000-0000-0000-0000-0000000000b1', auth.uid(), '2026-H2', 'self_review', 'early');

-- TEST: an employee cannot rate themselves
-- EXPECT ERROR: cannot change this review
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
insert into performance_reviews (organization_id, reviewee_id, reviewer_id, cycle, status)
  values (t_org(), '00000000-0000-0000-0000-0000000000b1', auth.uid(), '2026-H2', 'self_review');
select t_as('00000000-0000-0000-0000-0000000000b1');
update performance_reviews set rating = 5;

-- TEST: nobody reviews themselves
-- EXPECT ERROR: someone else
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
insert into performance_reviews (organization_id, reviewee_id, reviewer_id, cycle)
  values (t_org(), auth.uid(), auth.uid(), '2026-H2');

-- TEST: clients see no HR data or teams
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select t_assert((select count(*) from holidays) = 0, 'no holidays');
select t_assert((select count(*) from attendance) = 0, 'no attendance');
select t_assert((select count(*) from employee_profiles) = 0, 'no employees');
select t_assert((select count(*) from teams) = 0, 'no teams');

-- TEST: clients cannot request leave
-- EXPECT ERROR: not available
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  values (t_org(), gen_random_uuid(), t_monday(), t_monday(), 1);

-- TEST: a user with activity can be deleted
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into task_comments (task_id, project_id, organization_id, author_id, body)
  select id, project_id, organization_id, auth.uid(), 'note' from tasks where title = 'client task';
select t_as('00000000-0000-0000-0000-0000000000c1');
insert into messages (conversation_id, organization_id, body) values (t_thread(), t_org(), 'bye');
select t_as('00000000-0000-0000-0000-0000000000b1');
insert into attendance (organization_id) values (t_org());
reset role;
select set_config('request.jwt.claims', '', true);
delete from auth.users where id in ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1');
select t_assert((select count(*) from profiles) = 3, 'deleted');

-- TEST: an organization with projects, teams, HR data and files can be deleted
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into teams (organization_id, name, slug) values (t_org(), 'Core', 'core');
update projects set team_id = (select id from teams) where key = 'SECRET';
insert into task_assignees (task_id, project_id, organization_id, user_id)
  select id, project_id, organization_id, auth.uid() from tasks where title = 'client task';
insert into messages (conversation_id, organization_id, body) values (t_thread(), t_org(), 'hi');
insert into conversations (organization_id, kind, name, slug, is_private) values (t_org(), 'channel', 'gen', 'gen', false);
select t_as('00000000-0000-0000-0000-0000000000b1');
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday(), 1 from leave_types where code = 'annual';
reset role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
delete from public.organizations where slug = 'acme';
select t_assert((select count(*) from public.organizations) = 0, 'gone');
select t_assert((select count(*) from public.projects) = 0, 'projects gone');

-- TEST: whoever creates a channel owns it and adds people
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into conversations (organization_id, kind, name, slug, is_private, created_by)
  values (t_org(), 'channel', 'eng', 'eng', true, auth.uid());
select t_assert((select m.role from conversation_members m join conversations c on c.id = m.conversation_id
  where c.slug = 'eng' and m.user_id = auth.uid()) = 'owner', 'creator is owner');
insert into conversation_members (conversation_id, organization_id, user_id)
  select id, organization_id, '00000000-0000-0000-0000-0000000000e1' from conversations where slug = 'eng';
select t_assert((select count(*) from conversation_members m join conversations c on c.id = m.conversation_id
  where c.slug = 'eng') = 2, 'added');

-- TEST: joining a channel never makes you its owner
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into conversations (organization_id, kind, name, slug, is_private, created_by)
  values (t_org(), 'channel', 'open', 'open', false, auth.uid());
select t_as('00000000-0000-0000-0000-0000000000b1');
insert into conversation_members (conversation_id, organization_id, user_id, role)
  select id, organization_id, auth.uid(), 'owner' from conversations where slug = 'open';
select t_assert((select m.role from conversation_members m join conversations c on c.id = m.conversation_id
  where c.slug = 'open' and m.user_id = auth.uid()) = 'member', 'member only');
