-- Chat delivery, read receipts, unread counts, muting, alerts and the
-- activity notifications.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/chat.test.sql
--
-- Users: a1 owner, b1 and b2 employees, c1 client on APP, d1 super admin,
-- f1 owner of another organization.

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
  ('00000000-0000-0000-0000-0000000000b1', 'staff@acme.com', now(), '{"full_name":"Ethan Staff"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'second@acme.com', now(), '{"full_name":"Second Person"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'client@customer.com', now(), '{"full_name":"Clara Client"}'),
  ('00000000-0000-0000-0000-0000000000d1', 'super@trygone.com', now(), '{}'),
  ('00000000-0000-0000-0000-0000000000f1', 'owner@else.com', now(), '{}');
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
create or replace function public.t_u(k text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000000' || k)::uuid $$;
create or replace function public.t_org() returns uuid language sql security definer as $$
  select id from public.organizations where slug = 'acme' $$;
create or replace function public.t_project() returns uuid language sql security definer as $$
  select id from public.projects where key = 'APP' $$;
create or replace function public.t_thread(p_internal boolean) returns uuid language sql security definer as $$
  select id from public.conversations where project_id = public.t_project() and is_internal = p_internal $$;
create or replace function public.t_group() returns uuid language sql security definer as $$
  select id from public.conversations where name = 'Crew' $$;
create or replace function public.t_direct() returns uuid language sql security definer as $$
  select id from public.conversations where kind = 'direct' $$;
create or replace function public.t_task() returns uuid language sql security definer as $$
  select id from public.tasks where title = 'ship it' $$;
create or replace function public.t_say(p_conversation uuid, p_body text, p_mentions uuid[] default '{}')
returns void language sql as $$
  insert into public.messages (conversation_id, organization_id, body, mentioned_user_ids)
  values (p_conversation, public.t_org(), p_body, p_mentions);
$$;
grant execute on function public.t_say(uuid, text, uuid[]) to authenticated;
create or replace function public.t_unread(p_conversation uuid) returns integer language sql as $$
  select coalesce((select unread from public.my_chat_unread(public.t_org()) where conversation_id = p_conversation), -1);
$$;
grant execute on function public.t_unread(uuid) to authenticated;
-- The alert one person was sent about the latest message.
create or replace function public.t_alert(p_user uuid, p_body text) returns jsonb language sql security definer as $$
  select payload from realtime.sent where event = 'chat' and topic = 'user:' || p_user and payload ->> 'body' = p_body $$;
create or replace function public.t_told(p_user uuid, p_type text) returns integer language sql security definer as $$
  select count(*)::integer from public.notifications where user_id = p_user and type = p_type $$;
grant execute on function public.t_told(uuid, text) to authenticated;
create or replace function public.t_join(u uuid, k text) returns void language plpgsql security definer as $$
declare m uuid;
begin
  insert into public.organization_memberships (organization_id, user_id) values (public.t_org(), u) returning id into m;
  insert into public.membership_roles (membership_id, role_id, organization_id)
    select m, r.id, public.t_org() from public.roles r where r.organization_id = public.t_org() and r.key = k;
end $$;

select t_as(t_u('a1'));
set role authenticated;
select create_organization('Acme', 'acme');
reset role;
select t_as(t_u('f1'));
set role authenticated;
select create_organization('Else', 'else');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join(t_u('b1'), 'employee');
select t_join(t_u('b2'), 'employee');
select t_join(t_u('c1'), 'client');
insert into platform_admins (user_id, note) values (t_u('d1'), 'staff');

select t_as(t_u('a1'));
set role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'APP', 'The app', 'private');
insert into project_members (project_id, organization_id, user_id, role)
  values (t_project(), t_org(), t_u('b1'), 'member'), (t_project(), t_org(), t_u('c1'), 'viewer');
insert into conversations (organization_id, kind, name, created_by) values (t_org(), 'group', 'Crew', auth.uid());
insert into conversation_members (conversation_id, organization_id, user_id)
  values (t_group(), t_org(), t_u('b1')), (t_group(), t_org(), t_u('b2'));
select get_or_create_direct_conversation(t_org(), t_u('b1'));
insert into tasks (project_id, organization_id, title, number, status_id) values (t_project(), t_org(), 'ship it', 0, null);
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: being added to a project and a group is announced
select t_assert(t_told(t_u('b1'), 'project.added') = 1, 'project');
select t_assert(t_told(t_u('b2'), 'conversation.added') = 1, 'group');
select t_assert(t_told(t_u('a1'), 'conversation.added') = 0, 'not to the person who did it');

-- TEST: unread counts, then reading clears them and the notification
select t_as(t_u('a1')); set role authenticated;
select t_say(t_direct(), 'hello there');
select t_as(t_u('b1'));
select t_assert(t_unread(t_direct()) = 1, 'one unread');
select t_assert(t_told(t_u('b1'), 'message.direct') = 1, 'notified');
select mark_conversation_read(t_direct(), clock_timestamp());
select t_assert(t_unread(t_direct()) = 0, 'read');
reset role;
select t_assert((select read_at is not null from notifications where user_id = t_u('b1') and type = 'message.direct'), 'notification read');

-- TEST: ticks go from sent to delivered to seen
select t_as(t_u('a1')); set role authenticated;
select t_say(t_direct(), 'ticks');
select t_assert((select delivered_at is null from conversation_receipts(t_direct())), 'only sent');
select t_as(t_u('b1'));
select mark_chats_delivered();
select t_as(t_u('a1'));
select t_assert((select r.delivered_at >= m.created_at and r.read_at is null
                   from conversation_receipts(t_direct()) r, messages m where m.body = 'ticks'), 'delivered');
select t_as(t_u('b1'));
select mark_conversation_read(t_direct(), (select created_at from messages where body = 'ticks'));
select t_as(t_u('a1'));
select t_assert((select r.read_at >= m.created_at
                   from conversation_receipts(t_direct()) r, messages m where m.body = 'ticks'), 'seen');

-- TEST: a group lists everyone else, each with their own progress
select t_as(t_u('a1')); set role authenticated;
select t_say(t_group(), 'all hands');
select t_as(t_u('b1'));
select mark_conversation_read(t_group(), clock_timestamp());
select t_as(t_u('a1'));
select t_assert((select count(*) = 2 and count(read_at) = 1 from conversation_receipts(t_group())), 'one of two has read');

-- TEST: replying counts as having read
select t_as(t_u('a1')); set role authenticated;
select t_say(t_group(), 'question');
select t_as(t_u('b2'));
select t_say(t_group(), 'answer');
select t_assert(t_unread(t_group()) = 0, 'nothing unread after replying');

-- TEST: project discussions count unread messages too
select t_as(t_u('a1')); set role authenticated;
select t_say(t_thread(true), 'team news');
select t_say(t_thread(false), 'client news');
select t_as(t_u('b1'));
select t_assert(t_unread(t_thread(true)) = 1 and t_unread(t_thread(false)) = 1, 'staff see both');
select t_as(t_u('c1'));
select t_assert(t_unread(t_thread(false)) = 1, 'client counts theirs');
select t_assert(t_unread(t_thread(true)) = -1, 'client has no team thread');
select t_as(t_u('b2'));
select t_assert(t_unread(t_thread(true)) = -1, 'not on the project');

-- TEST: a client learns that staff read, not which staff
select t_as(t_u('c1')); set role authenticated;
select t_say(t_thread(false), 'from the client');
select t_as(t_u('b1'));
select mark_conversation_read(t_thread(false), clock_timestamp());
select t_as(t_u('c1'));
select t_assert((select count(*) >= 2 and count(user_id) = 0 and count(read_at) >= 1
                   from conversation_receipts(t_thread(false))), 'anonymous progress');

-- TEST: someone outside sees no receipts
select t_as(t_u('f1')); set role authenticated;
select t_assert((select count(*) from conversation_receipts(t_direct())) = 0, 'nothing');
select mark_conversation_read(t_direct(), clock_timestamp());
reset role;
select t_assert((select count(*) from conversation_states where user_id = t_u('f1')) = 0, 'no row');

-- TEST: people read only their own state
select t_as(t_u('b1')); set role authenticated;
select t_assert((select count(distinct user_id) from conversation_states) <= 1, 'own rows only');

-- TEST: nobody writes states directly
-- EXPECT ERROR: permission denied
select t_as(t_u('b1')); set role authenticated;
update conversation_states set read_at = now();

-- TEST: every reader is alerted, the writer is not
select t_as(t_u('a1')); set role authenticated;
select t_say(t_group(), '**bold** news');
reset role;
select t_assert((t_alert(t_u('b1'), 'bold news') ->> 'alert')::boolean, 'b1');
select t_assert((t_alert(t_u('b2'), 'bold news') ->> 'alert')::boolean, 'b2');
select t_assert(t_alert(t_u('a1'), 'bold news') is null, 'not the writer');
select t_assert(t_alert(t_u('b1'), 'bold news') ->> 'title' = 'Olivia Owner · Crew', 'title');

-- TEST: a muted chat alerts nobody who muted it, mentions included
select t_as(t_u('b1')); set role authenticated;
select set_conversation_notifications(t_group(), 'none');
select set_conversation_notifications(t_direct(), 'all', now() + interval '8 hours');
select t_assert((select muted from my_chat_unread(t_org()) where conversation_id = t_group()), 'shown as muted');
select t_as(t_u('a1'));
select t_say(t_group(), 'quiet', array[t_u('b1')]);
select t_say(t_direct(), 'later');
reset role;
select t_assert(not (t_alert(t_u('b1'), 'quiet') ->> 'alert')::boolean, 'muted for good');
select t_assert(not (t_alert(t_u('b1'), 'later') ->> 'alert')::boolean, 'muted for now');
select t_assert(t_told(t_u('b1'), 'message.mentioned') = 0 and t_told(t_u('b1'), 'message.direct') = 0, 'no list entry');
select t_as(t_u('b1')); set role authenticated;
select t_assert(t_unread(t_group()) >= 1, 'still counted as unread');

-- TEST: mentions only
select t_as(t_u('b1')); set role authenticated;
select set_conversation_notifications(t_group(), 'mentions');
select t_as(t_u('a1'));
select t_say(t_group(), 'general');
select t_say(t_group(), 'you', array[t_u('b1')]);
reset role;
select t_assert(not (t_alert(t_u('b1'), 'general') ->> 'alert')::boolean, 'quiet');
select t_assert((t_alert(t_u('b1'), 'you') ->> 'alert')::boolean, 'mention');

-- TEST: muting a conversation you are not in is refused
-- EXPECT ERROR: Join the conversation first
select t_as(t_u('f1')); set role authenticated;
select set_conversation_notifications(t_group(), 'none');

-- TEST: a client's alert names the organization, not the person
select t_as(t_u('b1')); set role authenticated;
select t_say(t_thread(false), 'update for you');
reset role;
select t_assert(t_alert(t_u('c1'), 'update for you') ->> 'title' = 'Acme team · The app', 'hidden');
select t_assert(t_alert(t_u('a1'), 'update for you') ->> 'title' = 'Ethan Staff · The app', 'staff see the name');

-- TEST: task changes and comments reach followers; internal notes skip clients
select t_as(t_u('a1')); set role authenticated;
insert into task_assignees (task_id, project_id, organization_id, user_id) values (t_task(), t_project(), t_org(), t_u('b1'));
update tasks set priority = 'high' where id = t_task();
insert into task_comments (task_id, project_id, organization_id, author_id, body, is_internal)
  values (t_task(), t_project(), t_org(), auth.uid(), 'look', true);
insert into task_attachments (task_id, project_id, organization_id, uploaded_by, storage_path, file_name)
  values (t_task(), t_project(), t_org(), auth.uid(), t_org() || '/tasks/' || t_task() || '/a.txt', 'a.txt');
delete from task_assignees where task_id = t_task();
reset role;
select t_assert(t_told(t_u('b1'), 'task.updated') = 1, 'updated');
select t_assert(t_told(t_u('b1'), 'task.commented') = 1, 'commented');
select t_assert(t_told(t_u('b1'), 'task.file_added') = 1, 'file');
select t_assert(t_told(t_u('b1'), 'task.unassigned') = 1, 'unassigned');
select t_assert(t_told(t_u('c1'), 'task.commented') = 0, 'client not told of internal notes');
select t_assert(t_told(t_u('a1'), 'task.updated') = 0, 'not yourself');

-- TEST: sprints, project status, teams, departments, roles and HR
select t_as(t_u('a1')); set role authenticated;
insert into sprints (organization_id, project_id, name, starts_on, ends_on) values (t_org(), t_project(), 'One', current_date, current_date + 7);
update sprints set status = 'active' where name = 'One';
update projects set status = 'on_hold' where id = t_project();
insert into teams (organization_id, name, slug) values (t_org(), 'Core', 'core');
insert into team_members (team_id, organization_id, user_id) select id, t_org(), t_u('b1') from teams where slug = 'core';
update team_members set role = 'lead' where user_id = t_u('b1');
insert into departments (organization_id, name, slug, head_user_id) values (t_org(), 'Eng', 'eng', t_u('b1'));
insert into employee_profiles (organization_id, user_id, job_title) values (t_org(), t_u('b1'), 'Developer')
  on conflict (organization_id, user_id) do update set job_title = excluded.job_title;
insert into holidays (organization_id, holiday_date, name) values (t_org(), current_date + 30, 'Founders day');
reset role;
update organization_memberships set joined_at = now() - interval '1 day' where user_id = t_u('b2') and organization_id = t_org();
select t_as(t_u('a1')); set role authenticated;
insert into membership_roles (membership_id, role_id, organization_id)
  select m.id, r.id, t_org() from organization_memberships m, roles r
   where m.user_id = t_u('b2') and r.organization_id = t_org() and r.key = 'hr_manager' and m.organization_id = t_org();
reset role;
select t_assert(t_told(t_u('b1'), 'sprint.status') = 1, 'sprint');
select t_assert(t_told(t_u('c1'), 'sprint.status') = 0, 'clients are not told about sprints');
select t_assert(t_told(t_u('c1'), 'project.status') = 1, 'project status');
select t_assert(t_told(t_u('b1'), 'team.membership') = 2, 'team');
select t_assert(t_told(t_u('b1'), 'department.head') = 1, 'department');
select t_assert(t_told(t_u('b1'), 'employee.updated') = 1, 'work details');
select t_assert(t_told(t_u('b2'), 'holiday.added') = 1 and t_told(t_u('c1'), 'holiday.added') = 0, 'holiday');
select t_assert(t_told(t_u('b2'), 'member.role') = 1, 'role');

-- TEST: removing someone from a project tells them
select t_as(t_u('a1')); set role authenticated;
delete from project_members where user_id = t_u('b1');
reset role;
select t_assert(t_told(t_u('b1'), 'project.removed') = 1, 'removed');

-- TEST: super admins hear about access requests
select submit_access_request('New Org', 'Nina', 'nina@neworg.com', null, null, null, null);
select t_assert(t_told(t_u('d1'), 'access.requested') = 1, 'request');

-- TEST: deleting a whole organization still works
insert into team_members (team_id, organization_id, user_id)
  select id, organization_id, t_u('b1') from teams limit 1;
delete from organizations where id = t_org();
select t_assert((select count(*) from conversation_states) = 0, 'states gone');

-- TEST: deleting an account still works
delete from auth.users where id = t_u('b2');
