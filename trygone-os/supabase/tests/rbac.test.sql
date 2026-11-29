-- TEST: refuse to run against a real Supabase project
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOP: this is a local test file. Run it with: node supabase/tests/run.mjs (see supabase/README.md). Never run it in the Supabase SQL editor.';
  end if;
end $$;

-- TEST: setup fixtures persist (committed)
update private.app_settings set open_organization_creation = true;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@trygone.com', now()),
  ('00000000-0000-0000-0000-00000000000b', 'bob@trygone.com', now()),
  ('00000000-0000-0000-0000-00000000000c', 'carol@other.com', now()),
  ('00000000-0000-0000-0000-00000000000d', 'dave@trygone.com', now()),
  ('00000000-0000-0000-0000-00000000000e', 'erin@trygone.com', null);
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
-- Alice creates the org (persisted for later tests)
select t_as('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select create_organization('TryGone', 'trygone');
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: profiles created by auth trigger
select t_assert((select count(*) from profiles) = 5, 'five profiles');

-- TEST: owner sees org and all permissions
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select t_assert((select count(*) from organizations) = 1, 'alice sees org');
select t_assert((select is_owner from my_organizations()), 'alice is owner');
select t_assert((select cardinality(permissions) from my_organizations()) = (select count(*) from permissions), 'owner has all perms');
select t_assert((select count(*) from roles where grants_all) = 1, 'owner role kept grants_all');

-- TEST: outsider sees nothing
select t_as('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
select t_assert((select count(*) from organizations) = 0, 'carol sees no org');
select t_assert((select count(*) from organization_memberships) = 0, 'carol sees no memberships');
select t_assert((select count(*) from profiles) = 1, 'carol sees only herself');

-- TEST: outsider cannot invite
-- EXPECT ERROR: permission to invite
select t_as('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
select create_invitation((select id from public.organizations limit 1), 'x@y.com',
  array[(select id from public.roles where key = 'employee')]);

-- TEST: invite + preview as anon + accept
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
create temp table tok as
  select * from create_invitation((select id from organizations), 'BOB@trygone.com',
    array[(select id from roles where key = 'employee')], 'employee');
grant select on tok to anon, authenticated;
select t_assert((select count(*) from organization_invitations where status = 'pending') = 1, 'pending invite visible to inviter');
select set_config('request.jwt.claims', '', true);
set local role anon;
select t_assert((get_invitation((select token from tok)) ->> 'email') = 'bob@trygone.com', 'anon preview works');
select t_assert(get_invitation('bogus') is null, 'bogus token gives null');
select t_as('00000000-0000-0000-0000-00000000000b');
set local role authenticated;
select accept_invitation((select token from tok));
select t_assert((select 'employee' = any(role_keys) from my_organizations()), 'bob is employee');
select t_assert((select not ('members.invite' = any(permissions)) from my_organizations()), 'bob cannot invite');
select t_assert(get_invitation((select token from tok)) is null, 'token consumed');

-- TEST: invitation for another email is rejected
-- EXPECT ERROR: different email
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
create temp table tok as select * from create_invitation((select id from organizations), 'dave@trygone.com',
    array[(select id from roles where key = 'employee')]);
grant select on tok to authenticated;
select t_as('00000000-0000-0000-0000-00000000000c');
select accept_invitation((select token from tok));

-- TEST: unconfirmed email cannot accept
-- EXPECT ERROR: Confirm your email
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
create temp table tok as select * from create_invitation((select id from organizations), 'erin@trygone.com',
    array[(select id from roles where key = 'employee')]);
grant select on tok to authenticated;
select t_as('00000000-0000-0000-0000-00000000000e');
select accept_invitation((select token from tok));

-- TEST: duplicate pending invitation rejected
-- EXPECT ERROR: already exists
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select create_invitation((select id from organizations), 'dave@trygone.com', array[(select id from roles where key = 'employee')]);
select create_invitation((select id from organizations), 'dave@trygone.com', array[(select id from roles where key = 'employee')]);

-- TEST: resend rotates token, old token dies
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
create temp table tok as select * from create_invitation((select id from organizations), 'dave@trygone.com',
    array[(select id from roles where key = 'employee')]);
grant select on tok to authenticated;
create temp table tok2 as select * from resend_invitation((select invitation_id from tok));
grant select on tok2 to authenticated;
select t_assert(get_invitation((select token from tok)) is null, 'old token invalid');
select t_assert(get_invitation((select token from tok2)) is not null, 'new token valid');

-- TEST: member cannot self-assign admin (no roles.assign)
-- EXPECT ERROR: permissions you do not hold
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
create temp table tok as select * from create_invitation((select id from organizations), 'dave@trygone.com',
    array[(select id from roles where key = 'employee')]);
grant select on tok to authenticated;
select t_as('00000000-0000-0000-0000-00000000000d');
select accept_invitation((select token from tok));
insert into membership_roles (membership_id, role_id, organization_id)
select m.id, r.id, m.organization_id from organization_memberships m join roles r on r.key = 'admin'
where m.user_id = '00000000-0000-0000-0000-00000000000d';

-- TEST: HR manager cannot grant admin (escalation)
-- EXPECT ERROR: permissions you do not hold
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
create temp table tok as select * from create_invitation((select id from organizations), 'dave@trygone.com',
    array[(select id from roles where key = 'hr_manager')]);
grant select on tok to authenticated;
select t_as('00000000-0000-0000-0000-00000000000d');
select accept_invitation((select token from tok));
select create_invitation((select id from organizations), 'zed@trygone.com', array[(select id from roles where key = 'admin')]);

-- TEST: HR manager can invite an employee
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
create temp table tok as select * from create_invitation((select id from organizations), 'dave@trygone.com',
    array[(select id from roles where key = 'hr_manager')]);
grant select on tok to authenticated;
select t_as('00000000-0000-0000-0000-00000000000d');
select accept_invitation((select token from tok));
select create_invitation((select id from organizations), 'zed@trygone.com', array[(select id from roles where key = 'employee')]);

-- TEST: last owner cannot drop owner role
-- EXPECT ERROR: at least one active owner
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
delete from membership_roles where role_id = (select id from roles where key = 'owner');

-- TEST: last owner cannot be suspended
-- EXPECT ERROR: at least one active owner
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
update organization_memberships set status = 'suspended' where user_id = '00000000-0000-0000-0000-00000000000a';

-- TEST: custom role cannot be created with grants_all
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
insert into roles (organization_id, key, name, grants_all, is_system) select id, 'ceo_office', 'CEO office', true, true from organizations;
select t_assert((select not grants_all and not is_system from roles where key = 'ceo_office'), 'flags coerced');

-- TEST: org cannot be moved
-- EXPECT ERROR: organization_id cannot be changed
-- The second organization is made by someone else (one organization per person).
select t_as('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
select create_organization('Other', 'other-org');
reset role;
select set_config('request.jwt.claims', '', true);
insert into organization_memberships (organization_id, user_id)
  select id, '00000000-0000-0000-0000-00000000000a' from organizations where slug = 'other-org';
insert into membership_roles (membership_id, role_id, organization_id)
  select m.id, ro.id, m.organization_id from organization_memberships m
    join roles ro on ro.organization_id = m.organization_id and ro.key = 'owner'
    join organizations o on o.id = m.organization_id and o.slug = 'other-org'
   where m.user_id = '00000000-0000-0000-0000-00000000000a';
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
update roles set organization_id = (select id from organizations where slug = 'other-org') where key = 'employee'
  and organization_id = (select id from organizations where slug = 'trygone');

-- TEST: removed member loses access
select t_as('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select accept_invitation(null) where false;
create temp table tok as select * from create_invitation((select id from organizations), 'dave@trygone.com',
    array[(select id from roles where key = 'employee')]);
grant select on tok to authenticated;
select t_as('00000000-0000-0000-0000-00000000000d');
select accept_invitation((select token from tok));
select t_assert((select count(*) from organizations) = 1, 'dave sees org');
select t_as('00000000-0000-0000-0000-00000000000a');
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-00000000000d';
select t_as('00000000-0000-0000-0000-00000000000d');
select t_assert((select count(*) from organizations) = 0, 'removed dave sees no org');

-- TEST: anon and authenticated requests are never trusted; service role is
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select t_assert(not private.is_trusted(), 'anon not trusted');
select t_as('00000000-0000-0000-0000-00000000000b');
select t_assert(not private.is_trusted(), 'user not trusted');
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select t_assert(private.is_trusted(), 'service role trusted');
