-- TEST: refuse to run against a real Supabase project
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOP: this is a local test file. Run it with: node supabase/tests/run.mjs (see supabase/README.md). Never run it in the Supabase SQL editor.';
  end if;
end $$;

-- TEST: fixtures (committed)
update private.app_settings set open_organization_creation = true;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@trygone.com', now()),
  ('00000000-0000-0000-0000-00000000000b', 'bob@trygone.com', now()),
  ('00000000-0000-0000-0000-00000000000c', 'carol@other.com', now()),
  ('00000000-0000-0000-0000-00000000000d', 'dave@trygone.com', now()),
  ('00000000-0000-0000-0000-00000000000f', 'frank@trygone.com', now()),
  ('00000000-0000-0000-0000-0000000000aa', 'second@other.com', now());
update public.profiles set full_name = initcap(split_part(email, '@', 1));
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
create or replace function public.t_org() returns uuid language sql stable security definer as $$ select id from public.organizations where slug = 'trygone' $$;
grant execute on function public.t_org() to anon, authenticated;
create or replace function public.t_role(k text) returns uuid language sql stable security definer as $$ select id from public.roles where key = k and organization_id = public.t_org() $$;
grant execute on function public.t_role(text) to anon, authenticated;
create or replace function public.t_join(u uuid, k text) returns void language plpgsql security definer as $$
declare m uuid;
begin
  insert into public.organization_memberships (organization_id, user_id) values (public.t_org(), u)
  on conflict (organization_id, user_id) do update set status = 'active' returning id into m;
  insert into public.membership_roles (membership_id, role_id, organization_id) values (m, public.t_role(k), public.t_org());
end $$;
select t_as('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select create_organization('TryGone', 'trygone');
-- A second organization needs a second creator (one organization per person).
select t_as('00000000-0000-0000-0000-0000000000aa');
select create_organization('Other Org', 'other-org');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join('00000000-0000-0000-0000-00000000000b', 'employee');
select t_join('00000000-0000-0000-0000-00000000000d', 'finance_manager');
select t_join('00000000-0000-0000-0000-00000000000f', 'admin');
commit;

-- TEST: org defaults seeded
select t_assert((select count(*) from leave_types where organization_id = t_org()) = 3, 'leave types');
select t_assert((select count(*) from expense_categories where organization_id = t_org()) = 7, 'expense categories');
select t_assert((select plan from subscriptions where organization_id = t_org()) = 'free', 'free plan');

-- TEST: employee cannot create a project
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into projects (organization_id, key, name) values (t_org(), 'BOB', 'Bob project');

-- TEST: project creation seeds workflow, lead, numbering, completion
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'tgo', 'TryGone OS', 'private') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
grant select on p to authenticated;
select t_assert((select key from p) = 'TGO', 'key uppercased');
select t_assert((select count(*) from task_statuses where project_id = (select id from p)) = 6, 'six statuses');
select t_assert((select role from project_members where project_id = (select id from p) and user_id = auth.uid()) = 'lead', 'creator is lead');
insert into tasks (project_id, title) select id, 'First' from p;
insert into tasks (project_id, title) select id, 'Second' from p;
select t_assert((select array_agg(number order by number) from tasks) = array[1,2], 'numbers 1,2');
select t_assert((select s.name from tasks t join task_statuses s on s.id = t.status_id where t.number = 1) = 'To do', 'default status');
update tasks set status_id = (select id from task_statuses where name = 'Done' and project_id = (select id from p)) where number = 1;
select t_assert((select completed_at is not null from tasks where number = 1), 'completed_at set');
select t_assert((select count(*) from task_activity where action = 'updated') = 1, 'activity logged');

-- TEST: private project hidden from non-members; visible after joining; viewer cannot write
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'PRV', 'Private', 'private') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
grant select on p to authenticated;
insert into tasks (project_id, title) select id, 'Secret' from p;
select t_as('00000000-0000-0000-0000-00000000000b');
select t_assert((select count(*) from tasks) = 0, 'bob sees no private tasks');
select t_assert((select count(*) from projects) = 0, 'bob sees no private project');
select t_as('00000000-0000-0000-0000-00000000000a');
insert into project_members (project_id, user_id, role) select id, '00000000-0000-0000-0000-00000000000b', 'viewer' from p;
select t_as('00000000-0000-0000-0000-00000000000b');
select t_assert((select count(*) from tasks) = 1, 'viewer sees task');
select t_assert((select count(*) from task_comments) = 0, 'no comments yet');
insert into task_comments (task_id, body) select id, 'viewer comment' from tasks;
select t_assert((select count(*) from task_comments) = 1, 'viewer can comment');

-- TEST: project viewer cannot create tasks
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into projects (organization_id, key, name, visibility) values (t_org(), 'PRV', 'Private', 'private') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
grant select on p to authenticated;
insert into project_members (project_id, user_id, role) select id, '00000000-0000-0000-0000-00000000000b', 'viewer' from p;
select t_as('00000000-0000-0000-0000-00000000000b');
insert into tasks (project_id, title) select id, 'nope' from p;

-- TEST: forged organization_id is overwritten from the project
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into projects (organization_id, key, name) values (t_org(), 'ORG', 'Open') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
grant select on p to authenticated;
insert into project_members (project_id, user_id) select id, '00000000-0000-0000-0000-00000000000b' from p;
select t_as('00000000-0000-0000-0000-00000000000b');
insert into tasks (project_id, organization_id, title)
  select id, (select id from organizations where slug = 'other-org'), 'forged' from p;
reset role;
select t_assert((select organization_id from tasks where title = 'forged') = t_org(), 'org taken from project');

-- TEST: assignment notifies, queues email, logs activity, broadcasts
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into projects (organization_id, key, name) values (t_org(), 'ASN', 'Assign') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
grant select on p to authenticated;
insert into tasks (project_id, title) select id, 'Do it' from p;
insert into task_assignees (task_id, user_id) select id, '00000000-0000-0000-0000-00000000000b' from tasks where title = 'Do it';
reset role;
select t_assert((select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000b' and type = 'task.assigned') = 1, 'notification');
select t_assert((select count(*) from email_outbox where template = 'TASK_ASSIGNED' and to_email = 'bob@trygone.com') = 1, 'email queued');
select t_assert((select variables ->> 'organization_slug' from email_outbox where template = 'TASK_ASSIGNED') = 'trygone', 'email vars');
select t_assert((select count(*) from task_activity where action = 'assigned') = 1, 'assigned activity');
select t_assert((select count(*) from realtime.sent where topic like 'project:%') > 0, 'broadcast');
select t_assert((select count(*) from realtime.sent where topic = 'user:00000000-0000-0000-0000-00000000000b') = 1, 'user broadcast');

-- TEST: email preference off suppresses the email but keeps in-app
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into notification_preferences (user_id, category, email) values (auth.uid(), 'tasks', false);
select t_as('00000000-0000-0000-0000-00000000000a');
insert into projects (organization_id, key, name) values (t_org(), 'ASN', 'Assign') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
grant select on p to authenticated;
insert into tasks (project_id, title) select id, 'Do it' from p;
insert into task_assignees (task_id, user_id) select id, '00000000-0000-0000-0000-00000000000b' from tasks where title = 'Do it';
reset role;
select t_assert((select count(*) from email_outbox) = 0, 'no email');
select t_assert((select count(*) from notifications where user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'in-app kept');

-- TEST: users cannot rewrite notification content
-- EXPECT ERROR: Only read and archived
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into projects (organization_id, key, name) values (t_org(), 'ASN', 'Assign') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
grant select on p to authenticated;
insert into tasks (project_id, title) select id, 'Do it' from p;
insert into task_assignees (task_id, user_id) select id, '00000000-0000-0000-0000-00000000000b' from tasks where title = 'Do it';
select t_as('00000000-0000-0000-0000-00000000000b');
update notifications set read_at = now();
select t_assert((select count(*) from notifications where read_at is not null) = 1, 'marked read');
update notifications set title = 'hacked';

-- TEST: outsider sees nothing across domains
select t_as('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
select t_assert((select count(*) from projects) = 0, 'projects');
select t_assert((select count(*) from roles) = 0, 'roles');
select t_assert((select count(*) from leave_types) = 0, 'leave types');
select t_assert((select count(*) from expense_categories) = 0, 'categories');

-- TEST: channels: self-join public, role forced, mentions filtered, DM dedupe, unread
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into conversations (organization_id, kind, name, slug, is_private)
  values (t_org(), 'channel', 'general', 'general', false) returning id;
create temp table c as select * from conversations order by created_at desc limit 1;
grant select on c to authenticated;
select t_as('00000000-0000-0000-0000-00000000000b');
insert into conversation_members (conversation_id, user_id, role) select id, auth.uid(), 'owner' from c;
select t_assert((select role from conversation_members where user_id = auth.uid()) = 'member', 'role forced');
select t_as('00000000-0000-0000-0000-00000000000a');
insert into messages (conversation_id, body, mentioned_user_ids)
  select id, 'hi @bob @carol', array['00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c']::uuid[] from c;
select t_assert((select mentioned_user_ids from messages limit 1) = array['00000000-0000-0000-0000-00000000000b']::uuid[], 'carol filtered');
select t_as('00000000-0000-0000-0000-00000000000b');
select t_assert((select unread from my_unread_counts(t_org()) where conversation_id = (select id from c)) = 1, 'bob unread 1');
select t_assert((select count(*) from notifications where type = 'message.mentioned') = 1, 'bob mentioned');
select t_assert(get_or_create_direct_conversation(t_org(), '00000000-0000-0000-0000-00000000000a')
              = get_or_create_direct_conversation(t_org(), '00000000-0000-0000-0000-00000000000a'), 'dm dedupe');
select t_as('00000000-0000-0000-0000-00000000000c');
select t_assert((select count(*) from messages) = 0, 'carol reads nothing');

-- TEST: member cannot promote themselves in a channel
-- EXPECT ERROR: Only moderators
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into conversations (organization_id, kind, name, slug, is_private)
  values (t_org(), 'channel', 'general', 'general', false) returning id;
create temp table c as select * from conversations order by created_at desc limit 1;
grant select on c to authenticated;
select t_as('00000000-0000-0000-0000-00000000000b');
insert into conversation_members (conversation_id, user_id) select id, auth.uid() from c;
update conversation_members set role = 'admin' where user_id = auth.uid();

-- TEST: cannot edit another person's message
-- EXPECT ERROR: own messages
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select get_or_create_direct_conversation(t_org(), '00000000-0000-0000-0000-00000000000b');
insert into messages (conversation_id, body) select id, 'from alice' from conversations where kind = 'direct';
select t_as('00000000-0000-0000-0000-00000000000b');
update messages set pinned_at = now();   -- allowed in a DM
select t_assert((select pinned_by from messages) = auth.uid(), 'pinned');
update messages set body = 'edited by bob';

-- TEST: private channel cannot be self-joined
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into conversations (organization_id, kind, name, slug, is_private)
  values (t_org(), 'channel', 'secret', 'secret', true) returning id;
create temp table c as select * from conversations order by created_at desc limit 1;
grant select on c to authenticated;
select t_as('00000000-0000-0000-0000-00000000000b');
insert into conversation_members (conversation_id, user_id) select id, auth.uid() from c;

-- TEST: expense workflow: submit, approve by finance, notify, no self-approval
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into expenses (organization_id, title, amount, expense_date, status) values (t_org(), 'Laptop stand', 45, current_date, 'submitted');
select t_assert((select count(*) from expenses) = 1, 'bob sees own');
select t_assert((select count(*) from invoices) = 0, 'bob sees no invoices');
select t_assert((select count(*) from budgets) = 0, 'bob sees no budgets');
select t_as('00000000-0000-0000-0000-00000000000d');
select t_assert((select count(*) from notifications where type = 'expense.approval_required') = 1, 'dave notified');
select decide_expense((select id from expenses), true, 'ok');
select t_as('00000000-0000-0000-0000-00000000000b');
select t_assert((select status from expenses) = 'approved', 'approved');
select t_assert((select count(*) from expense_approvals) = 1, 'approval visible to submitter');
select t_assert((select count(*) from notifications where type = 'expense.approved') = 1, 'bob notified');

-- TEST: approver cannot approve own expense
-- EXPECT ERROR: your own expense
select t_as('00000000-0000-0000-0000-00000000000d');
set local role authenticated;
insert into expenses (organization_id, title, amount, expense_date, status) values (t_org(), 'Mine', 10, current_date, 'submitted');
select decide_expense((select id from expenses where title = 'Mine'), true);

-- TEST: submitter cannot approve by direct update
-- EXPECT ERROR: approval workflow
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into expenses (organization_id, title, amount, expense_date, status) values (t_org(), 'Sneaky', 10, current_date, 'submitted');
update expenses set status = 'approved' where title = 'Sneaky';

-- TEST: employee cannot decide expenses
-- EXPECT ERROR: Expense not found
select t_as('00000000-0000-0000-0000-00000000000d');
set local role authenticated;
insert into expenses (organization_id, title, amount, expense_date, status) values (t_org(), 'Dave', 10, current_date, 'submitted');
select t_as('00000000-0000-0000-0000-00000000000b');
select decide_expense((select id from expenses where title = 'Dave'), true);

-- TEST: ledger is append-only
-- EXPECT ERROR: append-only
select t_as('00000000-0000-0000-0000-00000000000d');
set local role authenticated;
insert into financial_transactions (organization_id, occurred_on, kind, amount, description) values (t_org(), current_date, 'revenue', 500, 'Program fee');
update financial_transactions set amount = 1;
select t_assert((select amount from financial_transactions) = 500, 'update had no effect');
reset role;
update financial_transactions set amount = 1;

-- TEST: a role without finance.view sees core audit rows but no finance audit rows
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into expenses (organization_id, title, amount, expense_date, status) values (t_org(), 'Audit me', 10, current_date, 'submitted');
-- Administrators now hold every permission, so use a custom role with audit.view only.
reset role;
select set_config('request.jwt.claims', '', true);
insert into roles (organization_id, key, name) values (t_org(), 'auditor', 'Auditor');
insert into role_permissions (role_id, organization_id, permission_key) values (t_role('auditor'), t_org(), 'audit.view');
delete from membership_roles where membership_id = (select id from organization_memberships
  where organization_id = t_org() and user_id = '00000000-0000-0000-0000-00000000000f');
insert into membership_roles (membership_id, role_id, organization_id)
  select id, t_role('auditor'), organization_id from organization_memberships
   where organization_id = t_org() and user_id = '00000000-0000-0000-0000-00000000000f';
select t_as('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select t_assert((select count(*) from audit_logs where domain = 'core') > 0, 'auditor sees core audit');
select t_assert((select count(*) from audit_logs where domain = 'finance') = 0, 'auditor blind to finance audit');
select t_assert((select count(*) from expenses) = 0, 'auditor blind to expenses');
select t_as('00000000-0000-0000-0000-00000000000a');
select t_assert((select count(*) from audit_logs where domain = 'finance') > 0, 'owner sees finance audit');

-- TEST: leave request, decided by owner, requester notified; self-decision blocked
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days, status)
  select t_org(), id, current_date + (8 - extract(isodow from current_date))::int,
         current_date + (9 - extract(isodow from current_date))::int, 2, 'approved' from leave_types where code = 'annual';
select t_assert((select status from leave_requests) = 'pending', 'status forced pending');
select t_as('00000000-0000-0000-0000-00000000000a');
select decide_leave_request((select id from leave_requests), true, 'enjoy');
select t_as('00000000-0000-0000-0000-00000000000b');
select t_assert((select status from leave_requests) = 'approved', 'approved');
select t_assert((select count(*) from notifications where type = 'leave.approved') = 1, 'bob notified');

-- TEST: attendance only for today
-- EXPECT ERROR: only be recorded for today
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into attendance (organization_id, check_in_at) values (t_org(), now());
select t_assert((select count(*) from attendance) = 1, 'checked in');
insert into attendance (organization_id, work_date) values (t_org(), current_date - 10);

-- TEST: employee cannot read colleagues' attendance or HR records
select t_as('00000000-0000-0000-0000-00000000000d');
set local role authenticated;
insert into attendance (organization_id, check_in_at) values (t_org(), now());
select t_as('00000000-0000-0000-0000-00000000000b');
select t_assert((select count(*) from attendance) = 0, 'bob cannot see dave');
select t_assert((select count(*) from employment_records) = 0, 'no hr records');

-- TEST: certificate issue, public verification, who can read it
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into certificate_templates (organization_id, name, html)
  values (t_org(), 'Plain', '<p>{{recipient_name}} {{certificate_id}}</p>');
insert into certificates (organization_id, user_id, title, template_id)
  values (t_org(), '00000000-0000-0000-0000-00000000000b', 'Frontend Internship', (select id from certificate_templates));
create temp table cert as select verification_code from certificates;
grant select on cert to anon, authenticated;
reset role;
select set_config('request.jwt.claims', '', true);
select attach_certificate_file((select id from certificates), 'drive-file-0001', 'https://drive.google.com/file/d/drive-file-0001/view');
select set_config('request.jwt.claims', '', true);
set local role anon;
select t_assert((verify_certificate((select verification_code from cert)) ->> 'status') = 'valid', 'valid');
select t_assert((verify_certificate((select lower(verification_code) from cert)) ->> 'recipient_name') = 'Bob', 'case-insensitive');
select t_assert(verify_certificate('TG-0000-0000-0000') is null, 'unknown');
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select t_assert((select count(*) from certificates) = 1, 'holder sees');
select t_assert((select count(*) from notifications where type = 'academy.certificate_issued') = 1, 'holder notified');
select t_as('00000000-0000-0000-0000-00000000000d');
select t_assert((select count(*) from certificates) = 1, 'colleagues see a published certificate');

-- TEST: anon has no table access
-- EXPECT ERROR: permission denied
select set_config('request.jwt.claims', '', true);
set local role anon;
select count(*) from profiles;

-- TEST: documents sharing and storage path checks
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into documents (organization_id, title) values (t_org(), 'Notes') returning id;
create temp table d as select * from documents order by created_at desc limit 1;
grant select on d to authenticated;
select t_as('00000000-0000-0000-0000-00000000000d');
select t_assert((select count(*) from documents) = 0, 'dave cannot see restricted doc');
select t_assert(not private.can_access_org_file(t_org() || '/documents/' || (select id from d) || '/v1-notes.pdf', false), 'dave no file');
select t_as('00000000-0000-0000-0000-00000000000b');
insert into document_permissions (document_id, user_id, access) select id, '00000000-0000-0000-0000-00000000000d', 'view' from d;
select t_as('00000000-0000-0000-0000-00000000000d');
select t_assert((select count(*) from documents) = 1, 'dave sees shared doc');
select t_assert(private.can_access_org_file(t_org() || '/documents/' || (select id from d) || '/v1-notes.pdf', false), 'dave reads file');
select t_assert(not private.can_access_org_file(t_org() || '/documents/' || (select id from d) || '/v1-notes.pdf', true), 'dave cannot write');
select t_assert(not private.can_access_org_file('garbage/../path', false), 'garbage path denied');
select t_as('00000000-0000-0000-0000-00000000000c');
select t_assert(not private.can_access_org_file(t_org() || '/documents/' || (select id from d) || '/x', false), 'outsider denied');

-- TEST: realtime topic authorization
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select t_assert(private.can_join_topic('user:00000000-0000-0000-0000-00000000000b', false), 'own user topic');
select t_assert(not private.can_join_topic('user:00000000-0000-0000-0000-00000000000a', false), 'not alice topic');
select t_assert(private.can_join_topic('org:' || t_org(), true), 'org presence');
select t_assert(not private.can_join_topic('org:' || (select id from organizations where slug = 'other-org'), false) , 'other org presence');
select t_assert(not private.can_join_topic('nonsense', false), 'nonsense');
select t_as('00000000-0000-0000-0000-00000000000c');
select t_assert(not private.can_join_topic('org:' || t_org(), false), 'outsider presence');

-- TEST: jobs: permissioned types, requester-only cancel
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into jobs (organization_id, type) values (t_org(), 'document.process');
select t_assert((select status from jobs) = 'queued', 'queued');
update jobs set status = 'cancelled';
select t_assert((select status from jobs) = 'cancelled', 'cancelled');

-- TEST: employee cannot run reports
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into jobs (organization_id, type) values (t_org(), 'report.generate');

-- TEST: worker cannot be impersonated by marking a job succeeded
-- EXPECT ERROR: only be cancelled
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
insert into jobs (organization_id, type) values (t_org(), 'document.process');
update jobs set status = 'succeeded', result_path = 'x';

-- TEST: reminders and maintenance run cleanly
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into projects (organization_id, key, name) values (t_org(), 'DUE', 'Due') returning id;
create temp table p as select * from projects order by created_at desc limit 1;
insert into tasks (project_id, title, due_at) select id, 'Soon', now() + interval '2 hours' from p;
insert into task_assignees (task_id, user_id) select id, '00000000-0000-0000-0000-00000000000b' from tasks where title = 'Soon';
reset role;
select set_config('request.jwt.claims', '', true);
select private.run_reminders();
select private.run_reminders();
select t_assert((select count(*) from notifications where type = 'task.due_soon') = 1, 'one reminder, deduped');
select private.run_maintenance();

-- TEST: outbox claim/complete with backoff
reset role;
select private.enqueue_email('TASK_ASSIGNED', 'x@example.com', 'tasks', '{}'::jsonb);
select t_assert((select count(*) from claim_email_outbox(10)) = 1, 'claimed');
select t_assert((select count(*) from claim_email_outbox(10)) = 0, 'not claimed twice');
select complete_email_outbox((select id from email_outbox), false, 'boom');
select t_assert((select status from email_outbox) = 'queued' and (select next_attempt_at > now() from email_outbox), 'backoff');
insert into email_suppressions (email, reason) values ('y@example.com', 'bounced');
select t_assert(private.enqueue_email('TASK_ASSIGNED', 'Y@example.com', 'tasks') is null, 'suppressed');
