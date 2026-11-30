-- Member IDs and certificates.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/certificates.test.sql
--
-- Users: a1 owner of Acme, b1 employee, b2 intern, c1 client, d1 owner of Beta,
-- e1 joins later.

-- TEST: refuse to run against a real Supabase project
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOP: local test file only.';
  end if;
end $$;

-- TEST: setup fixtures persist (committed)
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000b2', 'intern@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000c1', 'client@customer.com', now()),
  ('00000000-0000-0000-0000-0000000000d1', 'owner@beta.com', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'later@acme.com', now());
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
create or replace function public.t_join(u uuid, k text, s text default 'acme') returns void language plpgsql security definer as $$
declare m uuid;
begin
  insert into public.organization_memberships (organization_id, user_id) values (public.t_org(s), u) returning id into m;
  insert into public.membership_roles (membership_id, role_id, organization_id) values (m, public.t_role(k, s), public.t_org(s));
end $$;
create or replace function public.t_number(u uuid) returns integer language sql security definer as $$
  select member_number from public.organization_memberships where user_id = u $$;
create or replace function public.t_cert() returns uuid language sql security definer as $$
  select id from public.certificates order by created_at limit 1 $$;
create or replace function public.t_template(n text default 'Plain', s text default 'acme') returns uuid
language sql security definer as $$
  select id from public.certificate_templates where organization_id = public.t_org(s) and name = n $$;
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
select create_organization('Beta', 'beta');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee');
select t_join('00000000-0000-0000-0000-0000000000b2', 'intern');
select t_join('00000000-0000-0000-0000-0000000000c1', 'client');
select t_join('00000000-0000-0000-0000-0000000000d1', 'owner', 'beta');
insert into certificate_templates (organization_id, name, html) values
  (t_org(), 'Plain', '<p>{{recipient_name}} {{ certificate_id }}</p>'),
  (t_org('beta'), 'Beta design', '<p>{{recipient_name}} {{certificate_id}}</p>');
commit;

-- TEST: members are numbered from 101 in the order they join, per organization
select t_assert(t_number('00000000-0000-0000-0000-0000000000a1') = 101, 'owner');
select t_assert(t_number('00000000-0000-0000-0000-0000000000b1') = 102, 'employee');
select t_assert(t_number('00000000-0000-0000-0000-0000000000b2') = 103, 'intern');
select t_assert(t_number('00000000-0000-0000-0000-0000000000d1') = 101, 'Beta counts separately');

-- TEST: clients get no ID
select t_assert(t_number('00000000-0000-0000-0000-0000000000c1') is null, 'client');

-- TEST: changing role keeps the ID
delete from membership_roles where membership_id =
  (select id from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000b2');
insert into membership_roles (membership_id, role_id, organization_id)
  select id, t_role('employee'), t_org() from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000b2';
select t_assert(t_number('00000000-0000-0000-0000-0000000000b2') = 103, 'same ID');

-- TEST: a removed member's ID is not reused
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-0000000000b2';
select t_join('00000000-0000-0000-0000-0000000000e1', 'intern');
select t_assert(t_number('00000000-0000-0000-0000-0000000000e1') = 104, 'next number');

-- TEST: the owner cannot change an ID
-- EXPECT ERROR: cannot be changed
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update organization_memberships set member_number = 1 where user_id = '00000000-0000-0000-0000-0000000000b1';

-- TEST: nobody calls the numbering function directly
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select private.assign_member_number((select id from organization_memberships limit 1));

-- TEST: an issued certificate is unpublished until its file is attached
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificates (organization_id, user_id, template_id, title, recipient_name, drive_file_id, drive_url, issued_at)
  values (t_org(), '00000000-0000-0000-0000-0000000000b1', t_template(), 'Certificate of Completion', 'Staff Person',
          'someone-elses-file', 'https://example.com/x', '2001-01-01');
select t_assert((select drive_file_id is null and drive_url is null from certificates), 'file ignored');
select t_assert((select issued_at > now() - interval '1 minute' from certificates), 'dated now');
select t_assert((select verification_code like 'TG-____-____-____' from certificates), 'code');
select t_assert(verify_certificate((select verification_code from certificates)) is null, 'not public yet');
select t_as('00000000-0000-0000-0000-0000000000b2');
select t_assert((select count(*) from certificates) = 0, 'colleague waits');
select t_as('00000000-0000-0000-0000-0000000000b1');
select t_assert((select count(*) from notifications where type = 'academy.certificate_issued') = 0, 'holder not told yet');

-- TEST: an employee cannot issue
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
insert into certificates (organization_id, user_id, template_id, title) values (t_org(), '00000000-0000-0000-0000-0000000000b1', t_template(), 'Self made');

-- TEST: clients can't be issued certificates
-- EXPECT ERROR: members of the organization
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificates (organization_id, user_id, template_id, title) values (t_org(), '00000000-0000-0000-0000-0000000000c1', t_template(), 'x title');

-- TEST: nor can people of another organization
-- EXPECT ERROR: members of the organization
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificates (organization_id, user_id, template_id, title) values (t_org(), '00000000-0000-0000-0000-0000000000d1', t_template(), 'x title');

-- TEST: users cannot attach a file
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select attach_certificate_file(gen_random_uuid(), 'drive-file-0001', 'https://drive.google.com/x');

-- TEST: publish fixture (committed)
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into certificates (organization_id, user_id, template_id, title, recipient_name, metadata)
  values (t_org(), '00000000-0000-0000-0000-0000000000b1', t_template(), 'Certificate of Completion', 'Staff Person',
          '{"programName": "Software Engineering", "date": "30 November 2026"}');
reset role;
select set_config('request.jwt.claims', '', false);
select attach_certificate_file(t_cert(), 'drive-file-0001', 'https://drive.google.com/file/d/drive-file-0001/view');
commit;

-- TEST: anyone can verify it and get the file
select set_config('request.jwt.claims', '', true);
create temp table code as select verification_code from certificates;
grant select on code to anon;
set local role anon;
select t_assert((verify_certificate((select lower(verification_code) from code)) ->> 'status') = 'valid', 'valid');
select t_assert((verify_certificate((select verification_code from code)) ->> 'program_title') = 'Software Engineering', 'program');
select t_assert((verify_certificate((select verification_code from code)) ->> 'file_id') = 'drive-file-0001', 'file');

-- TEST: holder and colleagues see it; clients and other organizations don't
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from certificates) = 1, 'holder');
select t_assert((select count(*) from notifications where type = 'academy.certificate_issued') = 1, 'holder told');
select t_as('00000000-0000-0000-0000-0000000000b2');
select t_assert((select count(*) from certificates) = 1, 'colleague');
select t_as('00000000-0000-0000-0000-0000000000c1');
select t_assert((select count(*) from certificates) = 0, 'client');
select t_as('00000000-0000-0000-0000-0000000000d1');
select t_assert((select count(*) from certificates) = 0, 'other organization');

-- TEST: an issued certificate cannot be rewritten
-- EXPECT ERROR: cannot be edited
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update certificates set recipient_name = 'Somebody Else';

-- TEST: nor pointed at another file
-- EXPECT ERROR: cannot be edited
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update certificates set drive_file_id = 'another-file-0002';

-- TEST: a second file is refused
-- EXPECT ERROR: already has a file
select attach_certificate_file(t_cert(), 'drive-file-0002', 'https://drive.google.com/x');

-- TEST: a published certificate cannot be deleted
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
delete from certificates;
select t_assert((select count(*) from certificates) = 1, 'still there');

-- TEST: revoking hides the file and says so
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update certificates set revoked_at = now(), revoked_reason = 'Issued by mistake';
select t_assert((verify_certificate((select verification_code from certificates)) ->> 'status') = 'revoked', 'revoked');
select t_assert((verify_certificate((select verification_code from certificates)) ->> 'file_id') is null, 'no file');
select t_as('00000000-0000-0000-0000-0000000000b2');
select t_assert((select count(*) from certificates) = 0, 'gone from profiles');

-- TEST: a revocation cannot be undone
-- EXPECT ERROR: stays revoked
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update certificates set revoked_at = now();
update certificates set revoked_at = null;

-- TEST: another organization cannot see our templates
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select t_assert((select array_agg(name) from certificate_templates) = array['Beta design'], 'own only');

-- TEST: nor use one of them
-- EXPECT ERROR: your organization
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
insert into certificates (organization_id, user_id, template_id, title)
  values (t_org('beta'), '00000000-0000-0000-0000-0000000000d1', t_template(), 'Borrowed');

-- TEST: not even the database owner can cross organizations
-- EXPECT ERROR: certificates_template_same_org
insert into certificates (organization_id, user_id, template_id, title)
  values (t_org('beta'), '00000000-0000-0000-0000-0000000000d1', t_template(), 'Borrowed');

-- TEST: a template is required
-- EXPECT ERROR: your organization
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificates (organization_id, user_id, title) values (t_org(), '00000000-0000-0000-0000-0000000000b1', 'No design');

-- TEST: an archived template cannot be used
-- EXPECT ERROR: your organization
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update certificate_templates set archived_at = now() where name = 'Plain';
insert into certificates (organization_id, user_id, template_id, title)
  values (t_org(), '00000000-0000-0000-0000-0000000000b1', t_template(), 'Old design');

-- TEST: an owner adds and changes templates
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificate_templates (organization_id, name, html) values (t_org(), 'Second', '<p>{{recipient_name}} {{certificate_id}}</p>');
update certificate_templates set name = 'Renamed' where name = 'Second';
select t_assert((select count(*) from certificate_templates where name = 'Renamed') = 1, 'renamed');

-- TEST: an issuer without organization rights reads but cannot add
-- EXPECT ERROR: row-level security
insert into membership_roles (membership_id, role_id, organization_id)
  select id, t_role('program_manager'), t_org() from organization_memberships where user_id = '00000000-0000-0000-0000-0000000000b2';
select t_as('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select t_assert((select count(*) from certificate_templates) = 1, 'reads');
insert into certificate_templates (organization_id, name, html) values (t_org(), 'Mine', '<p>{{recipient_name}} {{certificate_id}}</p>');

-- TEST: ordinary members see no templates
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from certificate_templates) = 0, 'hidden');

-- TEST: nobody gives themselves a built-in design
-- EXPECT ERROR: cannot be added or changed
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificate_templates (organization_id, name, kind, builtin_key)
  values (t_org(), 'Borrowed brand', 'builtin', 'trygone-editorial');

-- TEST: nor changes one
-- EXPECT ERROR: cannot be added or changed
insert into certificate_templates (organization_id, name, kind, builtin_key)
  values (t_org(), 'Built in', 'builtin', 'trygone-editorial');
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update certificate_templates set kind = 'html', builtin_key = null, html = '<p>{{recipient_name}} {{certificate_id}}</p>'
 where name = 'Built in';

-- TEST: a template must carry the name and the certificate ID
-- EXPECT ERROR: certificate_templates_content
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificate_templates (organization_id, name, html) values (t_org(), 'No ID', '<p>{{recipient_name}}</p>');

-- TEST: templates cannot be deleted
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
delete from certificate_templates;
