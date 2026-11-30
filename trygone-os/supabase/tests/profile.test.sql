-- Personal details and profile pictures.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/profile.test.sql
--
-- Users: a1 owner, b1 employee, b2 employee, c1 client, e1 HR manager,
-- f1 owner of another organization.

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
  ('00000000-0000-0000-0000-0000000000b2', 'other@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000c1', 'client@customer.com', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'hr@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000f1', 'owner@else.com', now());
create or replace function public.t_as(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function public.t_as(uuid) to anon, authenticated;
create or replace function public.t_assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $$;
grant execute on function public.t_assert(boolean, text) to anon, authenticated;
create or replace function public.t_join(u uuid, k text) returns void language plpgsql security definer as $$
declare m uuid; o uuid;
begin
  select id into o from public.organizations where slug = 'acme';
  insert into public.organization_memberships (organization_id, user_id) values (o, u) returning id into m;
  insert into public.membership_roles (membership_id, role_id, organization_id)
    select m, r.id, o from public.roles r where r.organization_id = o and r.key = k;
end $$;

select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
reset role;
select t_as('00000000-0000-0000-0000-0000000000f1');
set role authenticated;
select create_organization('Else', 'else');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee');
select t_join('00000000-0000-0000-0000-0000000000b2', 'employee');
select t_join('00000000-0000-0000-0000-0000000000c1', 'client');
select t_join('00000000-0000-0000-0000-0000000000e1', 'hr_manager');

select t_as('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
insert into profile_details (user_id, date_of_birth, address, emergency_contact_name)
  values (auth.uid(), '1999-04-02', '1 Main Street', 'Sam');
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: a person reads and changes their own details
select t_as('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
update profile_details set city = 'Lahore' where user_id = auth.uid();
select t_assert((select city from profile_details) = 'Lahore', 'own details saved');

-- TEST: a colleague cannot read them
select t_as('00000000-0000-0000-0000-0000000000b2');
set role authenticated;
select t_assert((select count(*) from profile_details) = 0, 'colleague sees nothing');

-- TEST: a client cannot read them
select t_as('00000000-0000-0000-0000-0000000000c1');
set role authenticated;
select t_assert((select count(*) from profile_details) = 0, 'client sees nothing');

-- TEST: another organization cannot read them
select t_as('00000000-0000-0000-0000-0000000000f1');
set role authenticated;
select t_assert((select count(*) from profile_details) = 0, 'outsider sees nothing');

-- TEST: HR reads them
select t_as('00000000-0000-0000-0000-0000000000e1');
set role authenticated;
select t_assert((select count(*) from profile_details) = 1, 'HR reads');

-- TEST: HR cannot change them
select t_as('00000000-0000-0000-0000-0000000000e1');
set role authenticated;
update profile_details set city = 'Elsewhere';
reset role;
select t_assert((select city from profile_details) is null, 'unchanged by HR');

-- TEST: nobody writes details for someone else
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into profile_details (user_id) values ('00000000-0000-0000-0000-0000000000b2');

-- TEST: signed-out visitors get nothing
-- EXPECT ERROR: permission denied
set role anon;
select * from profile_details;

-- TEST: a person uploads a picture into their own folder
select t_as('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
insert into storage.objects (bucket_id, name, owner_id) values ('avatars', auth.uid() || '/me.webp', auth.uid()::text);
update profiles set avatar_path = auth.uid() || '/me.webp' where id = auth.uid();
select t_assert((select avatar_path is not null from profiles where id = auth.uid()), 'picture saved');

-- TEST: not into someone else's folder
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b2');
set role authenticated;
insert into storage.objects (bucket_id, name, owner_id)
  values ('avatars', '00000000-0000-0000-0000-0000000000b1/other.webp', auth.uid()::text);
