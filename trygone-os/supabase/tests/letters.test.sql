-- Offer letters and experience letters.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/letters.test.sql
--
-- Users: a1 owner of Acme, b1 employee, b2 colleague, b3 HR manager,
-- b4 program manager, b5 has left, d1 owner of Beta.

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
  ('00000000-0000-0000-0000-0000000000b2', 'mate@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000b3', 'hr@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000b4', 'programs@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000b5', 'left@acme.com', now()),
  ('00000000-0000-0000-0000-0000000000d1', 'owner@beta.com', now());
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
create or replace function public.t_template(n text) returns uuid language sql security definer as $$
  select id from public.certificate_templates where name = n $$;
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
select create_organization('Beta', 'beta');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee');
select t_join('00000000-0000-0000-0000-0000000000b2', 'employee');
select t_join('00000000-0000-0000-0000-0000000000b3', 'hr_manager');
select t_join('00000000-0000-0000-0000-0000000000b4', 'program_manager');
select t_join('00000000-0000-0000-0000-0000000000b5', 'employee');
select t_join('00000000-0000-0000-0000-0000000000d1', 'owner', 'beta');
update organization_memberships set status = 'removed' where user_id = '00000000-0000-0000-0000-0000000000b5';
insert into certificate_templates (organization_id, name, document_type, html) values
  (t_org(), 'Offer', 'offer_letter', '<p>{{recipient_name}} {{document_id}} {{compensation}}</p>'),
  (t_org(), 'Award', 'certificate', '<p>{{recipient_name}} {{certificate_id}}</p>');
commit;

-- TEST: HR adds letter templates but not certificate designs
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
insert into certificate_templates (organization_id, name, document_type, html)
  values (t_org(), 'Experience', 'experience_letter', '<p>{{recipient_name}} {{certificate_id}}</p>');
select t_assert((select count(*) from certificate_templates) = 2, 'HR sees letter templates only');
insert into certificate_templates (organization_id, name, html) values (t_org(), 'Mine', '<p>{{recipient_name}} {{certificate_id}}</p>');

-- TEST: a template cannot change what it makes
-- EXPECT ERROR: cannot change what it makes
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update certificate_templates set document_type = 'certificate' where name = 'Offer';

-- TEST: issuing certificates does not allow issuing letters, whatever type is claimed
-- EXPECT ERROR: row-level security
select t_as('00000000-0000-0000-0000-0000000000b4');
set local role authenticated;
insert into certificates (organization_id, user_id, template_id, title, recipient_name, document_type)
  values (t_org(), '00000000-0000-0000-0000-0000000000b1', t_template('Offer'), 'Offer', 'Staff Person', 'certificate');

-- TEST: a certificate still needs a member
-- EXPECT ERROR: members of the organization
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into certificates (organization_id, template_id, title, recipient_name)
  values (t_org(), t_template('Award'), 'Award', 'Stranger');

-- TEST: a letter with no account needs a name
-- EXPECT ERROR: recipient
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
insert into certificates (organization_id, template_id, title, recipient_name)
  values (t_org(), t_template('Offer'), 'Offer', ' ');

-- TEST: HR issues to a member, a candidate and someone who left (committed)
select t_as('00000000-0000-0000-0000-0000000000b3');
set role authenticated;
insert into certificates (organization_id, user_id, template_id, title, recipient_name, metadata) values
  (t_org(), '00000000-0000-0000-0000-0000000000b1', t_template('Offer'), 'Offer Letter', 'Staff Person', '{"programName": "Engineer", "compensation": "1000"}'),
  (t_org(), null, t_template('Offer'), 'Offer Letter', 'New Candidate', '{}'),
  (t_org(), '00000000-0000-0000-0000-0000000000b5', t_template('Offer'), 'Offer Letter', 'Past Person', '{}');
select t_assert((select count(*) from certificates where document_type = 'offer_letter') = 3, 'type from template');
reset role;
select set_config('request.jwt.claims', '', false);
select attach_certificate_file(id, 'drive-file-' || substr(replace(id::text, '-', ''), 1, 12), 'https://drive.google.com/x')
  from certificates;
commit;

-- TEST: the holder is told; the candidate and the leaver are not
select t_assert((select count(*) from notifications where type = 'hr.letter_issued') = 1, 'one told');
select t_assert((select count(*) from email_outbox where template = 'CERTIFICATE_ISSUED') = 0, 'no certificate email');

-- TEST: only HR and the person named see a letter
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from certificates) = 1, 'holder sees own');
select t_as('00000000-0000-0000-0000-0000000000b2');
select t_assert((select count(*) from certificates) = 0, 'colleague sees none');
select t_as('00000000-0000-0000-0000-0000000000b4');
select t_assert((select count(*) from certificates) = 0, 'program manager sees none');
select t_as('00000000-0000-0000-0000-0000000000d1');
select t_assert((select count(*) from certificates) = 0, 'other organization sees none');
select t_as('00000000-0000-0000-0000-0000000000b3');
select t_assert((select count(*) from certificates) = 3, 'HR sees all');

-- TEST: a website verifies a letter but is never given the file
insert into api_keys (organization_id, name, kind, key_hash, prefix)
  values (t_org(), 'Site', 'publishable', repeat('a', 64), 'tg_pk_test');
select t_assert(
  (select (r ->> 'type') = 'offer_letter' and (r ->> 'status') = 'valid' and not (r ->> 'has_file')::boolean
          and r ->> 'file_id' is null and r::text not like '%1000%'
     from (select api_certificate(repeat('a', 64), verification_code) as r
             from certificates where recipient_name = 'Staff Person') x),
  'verified without file or salary');

-- TEST: revoking works for HR
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
update certificates set revoked_at = now(), revoked_reason = 'Withdrawn';
select t_assert((select count(*) from certificates where revoked_at is not null) = 3, 'revoked');

-- TEST: a candidate's letter becomes theirs when they accept the invitation
insert into auth.users (id, email, email_confirmed_at)
  values ('00000000-0000-0000-0000-0000000000c1', 'Hire@Example.com', now());
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
insert into certificates (organization_id, template_id, title, recipient_name, recipient_email)
  values (t_org(), t_template('Offer'), 'Offer Letter', 'Hired Person', '  HIRE@example.com ');
select t_assert((select user_id is null and recipient_email = 'hire@example.com'
                   from certificates where recipient_name = 'Hired Person'), 'stored tidy and unlinked');
select t_as('00000000-0000-0000-0000-0000000000a1');
create temp table tok on commit drop as
  select * from create_invitation(t_org(), 'hire@example.com', array[t_role('employee')]);
select t_as('00000000-0000-0000-0000-0000000000c1');
select accept_invitation((select token from tok));
select t_assert((select user_id = '00000000-0000-0000-0000-0000000000c1'
                   from certificates where recipient_name = 'Hired Person'), 'linked on joining');
select t_assert((select count(*) from certificates) = 1, 'they see their letter and no other');

-- TEST: an email of a current member links at once; clients get no letters
insert into auth.users (id, email, email_confirmed_at)
  values ('00000000-0000-0000-0000-0000000000c2', 'client@example.com', now());
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
insert into certificates (organization_id, template_id, title, recipient_name, recipient_email) values
  (t_org(), t_template('Offer'), 'Offer Letter', 'Typed Member', 'mate@acme.com'),
  (t_org(), t_template('Offer'), 'Offer Letter', 'Client Person', 'client@example.com');
select t_assert((select user_id = '00000000-0000-0000-0000-0000000000b2'
                   from certificates where recipient_name = 'Typed Member'), 'linked on issue');
reset role;
select t_join('00000000-0000-0000-0000-0000000000c2', 'client');
select t_assert((select user_id is null from certificates where recipient_name = 'Client Person'), 'client not linked');

-- TEST: HR links a letter by hand, and the person is told
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select link_letter((select id from certificates where recipient_name = 'New Candidate'), '00000000-0000-0000-0000-0000000000b2');
select t_assert((select user_id = '00000000-0000-0000-0000-0000000000b2'
                   from certificates where recipient_name = 'New Candidate'), 'linked');
reset role;
select t_assert((select count(*) from notifications where user_id = '00000000-0000-0000-0000-0000000000b2'
                  and type = 'hr.letter_issued') = 1, 'told');

-- TEST: a linked letter cannot be moved to someone else
-- EXPECT ERROR: already linked
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select link_letter((select id from certificates where recipient_name = 'Staff Person'), '00000000-0000-0000-0000-0000000000b2');

-- TEST: a colleague cannot link a letter to themselves
-- EXPECT ERROR: cannot link
select set_config('t.letter', (select id::text from certificates where recipient_name = 'New Candidate'), true);
select t_as('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select link_letter(current_setting('t.letter')::uuid, '00000000-0000-0000-0000-0000000000b2');

-- TEST: nor can another organization
-- EXPECT ERROR: cannot link
select set_config('t.letter', (select id::text from certificates where recipient_name = 'New Candidate'), true);
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select link_letter(current_setting('t.letter')::uuid, '00000000-0000-0000-0000-0000000000d1');

-- TEST: the email cannot be changed afterwards
-- EXPECT ERROR: cannot be edited
select t_as('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
update certificates set recipient_email = 'mate@acme.com' where recipient_name = 'New Candidate';
