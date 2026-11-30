-- Organization creation, internal notes, leave limits, error log.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/hardening.test.sql
--
-- Users: a1 super admin and owner, b1 employee, c1 client (member on WEB),
-- f1 signed-up stranger.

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
create or replace function public.t_project() returns uuid language sql security definer as $$
  select id from public.projects where key = 'WEB' $$;
create or replace function public.t_task() returns uuid language sql security definer as $$
  select id from public.tasks where title = 'work' $$;
create or replace function public.t_thread(p_internal boolean) returns uuid language sql security definer as $$
  select id from public.conversations where project_id = public.t_project() and is_internal = p_internal $$;
create or replace function public.t_monday() returns date language sql as $$
  select (date_trunc('year', current_date) + interval '1 year' + interval '1 month')::date
         + (8 - extract(isodow from (date_trunc('year', current_date) + interval '1 year' + interval '1 month')))::int % 7 $$;
create or replace function public.t_join(u uuid, k text) returns void language plpgsql security definer as $$
declare m uuid;
begin
  insert into public.organization_memberships (organization_id, user_id) values (public.t_org(), u) returning id into m;
  insert into public.membership_roles (membership_id, role_id, organization_id)
    select m, id, organization_id from public.roles where organization_id = public.t_org() and key = k;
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
insert into project_members (project_id, organization_id, user_id, role) values
  (t_project(), t_org(), '00000000-0000-0000-0000-0000000000b1', 'member'),
  (t_project(), t_org(), '00000000-0000-0000-0000-0000000000c1', 'member');
insert into tasks (project_id, organization_id, title, number, status_id) values (t_project(), t_org(), 'work', 0, null);
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: a signed-up stranger cannot create an organization
-- EXPECT ERROR: Only TryGone can create organizations
select t_as('00000000-0000-0000-0000-0000000000f1');
set local role authenticated;
select create_organization('Mine', 'mine');

-- TEST: an organization member cannot create another organization
-- EXPECT ERROR: Only TryGone can create organizations
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select create_organization('Mine', 'mine');

-- TEST: users cannot open organization creation themselves
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000f1');
set local role authenticated;
update private.app_settings set open_organization_creation = true;

-- TEST: internal comments are hidden from clients
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into task_comments (task_id, project_id, organization_id, author_id, body, is_internal, mentioned_user_ids)
  values (t_task(), t_project(), t_org(), auth.uid(), 'secret', true, array['00000000-0000-0000-0000-0000000000c1'::uuid]);
insert into task_comments (task_id, project_id, organization_id, author_id, body)
  values (t_task(), t_project(), t_org(), auth.uid(), 'for you');
select t_assert((select count(*) from task_comments) = 2, 'staff see both');
select t_as('00000000-0000-0000-0000-0000000000c1');
select t_assert((select array_agg(body) from task_comments) = array['for you'], 'client sees one');
select t_assert((select count(*) from notifications
                  where type like '%mentioned' or body ~* 'secret|between us') = 0, 'no mention leak');

-- TEST: a client cannot write an internal comment
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into task_comments (task_id, project_id, organization_id, author_id, body, is_internal)
  values (t_task(), t_project(), t_org(), auth.uid(), 'x', true);

-- TEST: the team thread is closed to clients
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into messages (conversation_id, organization_id, body, mentioned_user_ids)
  values (t_thread(true), t_org(), 'between us', array['00000000-0000-0000-0000-0000000000c1'::uuid]);
insert into messages (conversation_id, organization_id, body) values (t_thread(false), t_org(), 'hello client');
select t_as('00000000-0000-0000-0000-0000000000c1');
select t_assert((select array_agg(body) from messages) = array['hello client'], 'client thread only');
select t_assert((select count(*) from conversations) = 1, 'one thread visible');
select t_assert((select count(*) from notifications
                  where type like '%mentioned' or body ~* 'secret|between us') = 0, 'no mention leak');

-- TEST: a client cannot post in the team thread
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
insert into messages (conversation_id, organization_id, body) values (t_thread(true), t_org(), 'let me in');

-- TEST: the team thread cannot be opened to clients
-- EXPECT ERROR: cannot be moved or converted
insert into conversation_members (conversation_id, organization_id, user_id, role)
  values (t_thread(true), t_org(), '00000000-0000-0000-0000-0000000000a1', 'owner');
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update conversations set is_internal = false, is_project_thread = false where id = t_thread(true);

-- TEST: leave within the allowance is accepted
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday() + 11, 1 from leave_types where code = 'annual';
select t_assert((select days from leave_requests) = 10, 'ten weekdays');

-- TEST: leave beyond what is left is refused
-- EXPECT ERROR: Not enough leave left: 4 day
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday() + 11, 1 from leave_types where code = 'annual';
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday() + 14, t_monday() + 18, 1 from leave_types where code = 'annual';

-- TEST: a personal allocation raises the limit
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into leave_balances (organization_id, user_id, leave_type_id, year, allocated_days, carried_over)
  select t_org(), '00000000-0000-0000-0000-0000000000b1', id, extract(year from t_monday()), 20, 0
    from leave_types where code = 'annual' and organization_id = t_org();
select t_as('00000000-0000-0000-0000-0000000000b1');
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday() + 18, 1 from leave_types where code = 'annual';
select t_assert((select days from leave_requests) = 15, 'accepted');

-- TEST: unlimited leave types have no limit
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into leave_requests (organization_id, leave_type_id, starts_on, ends_on, days)
  select t_org(), id, t_monday(), t_monday() + 32, 1 from leave_types where code = 'unpaid';

-- TEST: users cannot read the error log
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select count(*) from app_errors;
