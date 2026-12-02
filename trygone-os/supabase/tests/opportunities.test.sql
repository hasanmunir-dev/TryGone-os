-- Opportunities, applications and the public API: isolation between organizations,
-- key types, staff access.
-- Run: node supabase/tests/run.mjs supabase/migrations supabase/tests/opportunities.test.sql
--
-- Users: a1 super admin and owner of Acme, d1 owner of Beta, h1 HR manager of Acme,
-- b1 employee of Acme (no recruitment permissions).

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
  ('00000000-0000-0000-0000-0000000000d1', 'owner@beta.com', now()),
  ('00000000-0000-0000-0000-0000000000e1', 'hr@acme.com', now());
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
create table public.t_keys (label text primary key, raw text not null);
create or replace function public.t_key_id(label text) returns uuid language sql security definer as $$
  select k.id from public.api_keys k join public.t_keys t on k.key_hash = private.hash_token(t.raw) where t.label = $1 $$;
create or replace function public.t_hash(label text) returns text language sql security definer as $$
  select private.hash_token(raw) from public.t_keys where t_keys.label = $1 $$;

select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select create_organization('Acme', 'acme');
select create_organization('Beta', 'beta');
reset role;
select set_config('request.jwt.claims', '', false);
select t_join('00000000-0000-0000-0000-0000000000d1', 'owner', 'beta');
select t_join('00000000-0000-0000-0000-0000000000b1', 'employee');
select t_join('00000000-0000-0000-0000-0000000000e1', 'hr_manager');

-- Acme: a publishable and a secret key, a published career, an internship in draft, a workshop.
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into public.t_keys select 'acme-pub', (create_api_key(t_org(), 'Careers site', 'publishable', array['https://careers.acme.com']))->>'key';
insert into public.t_keys select 'acme-sec', (create_api_key(t_org(), 'Server', 'secret', '{}'))->>'key';
insert into listings (organization_id, kind, slug, title, summary, status, department, employment_type, arrangement)
  values (t_org(), 'career', 'designer', 'Product Designer', 'Design things', 'published', 'Design', 'Team role', 'Remote');
insert into listings (organization_id, kind, slug, title, summary, status)
  values (t_org(), 'internship', 'draft-intern', 'Draft Intern', 'Not yet', 'draft');
insert into listings (organization_id, kind, slug, title, summary, status, starts_on, seats, details)
  values (t_org(), 'workshop', 'git-workshop', 'Git workshop', 'Learn git', 'published', current_date + 10, 2,
          '{"facilitator":"Sam","format":"Online"}');
insert into listings (organization_id, kind, slug, title, summary, status, starts_on)
  values (t_org(), 'workshop', 'old-workshop', 'Old workshop', 'Held', 'published', current_date - 10);
reset role;
select set_config('request.jwt.claims', '', false);

-- Beta: its own key and listing, with the same slug as Acme's.
select t_as('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
insert into public.t_keys select 'beta-sec', (create_api_key(t_org('beta'), 'Beta server', 'secret', '{}'))->>'key';
insert into listings (organization_id, kind, slug, title, summary, status)
  values (t_org('beta'), 'career', 'designer', 'Beta Designer', 'Beta design', 'published');
reset role;
select set_config('request.jwt.claims', '', false);
commit;

-- TEST: the key is stored hashed and the raw key is never in the table
select t_assert((select count(*) from api_keys where key_hash = private.hash_token((select raw from t_keys where label = 'acme-pub'))) = 1, 'hash stored');
select t_assert((select count(*) from api_keys where key_hash like 'tg%') = 0, 'no raw keys');
select t_assert((select raw from t_keys where label = 'acme-pub') like 'tgpk_%', 'publishable prefix');
select t_assert((select raw from t_keys where label = 'acme-sec') like 'tgsk_%', 'secret prefix');

-- TEST: a browser session cannot read the key hash column
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select key_hash from api_keys;

-- TEST: owners see their keys without the hash
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select t_assert((select count(*) from (select id, name, prefix, kind from api_keys where organization_id = t_org()) k) = 2, 'owner sees both keys of Acme');

-- TEST: an employee cannot create a key
-- EXPECT ERROR: permission
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select create_api_key(t_org(), 'Nope', 'secret', '{}');

-- TEST: an HR manager cannot create keys (needs api_keys.manage)
-- EXPECT ERROR: permission
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
select create_api_key(t_org(), 'Nope', 'secret', '{}');

-- TEST: nobody can create a key for another organization
-- EXPECT ERROR: permission
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select create_api_key(t_org(), 'Sneaky', 'secret', '{}');

-- TEST: secret keys cannot be limited by website
-- EXPECT ERROR: not limited
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select create_api_key(t_org(), 'Odd', 'secret', array['https://x.com']);

-- TEST: a malformed website address is refused
-- EXPECT ERROR: website address
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select create_api_key(t_org(), 'Odd', 'publishable', array['not a url']);

-- TEST: the API functions cannot be called by a browser session
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select api_listings('x');

-- TEST: the API functions cannot be called anonymously
-- EXPECT ERROR: permission denied
set local role anon;
select api_listings('x');

-- TEST: a made-up key is refused
-- EXPECT ERROR: Invalid API key
select api_listings(private.hash_token('tgpk_nonsense'));

-- TEST: a key only sees its own organization's published listings
select t_assert((select (api_listings(t_hash('acme-pub')) ->> 'total')::int) = 3, 'acme: career + two workshops, no draft');
select t_assert((select count(*) from jsonb_array_elements(api_listings(t_hash('acme-pub')) -> 'data') e where e ->> 'title' like 'Beta%') = 0, 'no Beta rows');
select t_assert((select (api_listings(t_hash('beta-sec')) ->> 'total')::int) = 1, 'beta sees one');
select t_assert((api_listings(t_hash('beta-sec')) -> 'data' -> 0 ->> 'title') = 'Beta Designer', 'beta sees its own');

-- TEST: the same slug resolves to each organization's own listing
select t_assert((api_listing(t_hash('acme-pub'), 'designer') ->> 'title') = 'Product Designer', 'acme designer');
select t_assert((api_listing(t_hash('beta-sec'), 'designer') ->> 'title') = 'Beta Designer', 'beta designer');

-- TEST: a draft listing is not served
-- EXPECT ERROR: not found
select api_listing(t_hash('acme-pub'), 'draft-intern');

-- TEST: another organization's listing id is not served
-- EXPECT ERROR: not found
select api_listing(t_hash('beta-sec'), (select id::text from listings where slug = 'git-workshop'));

-- TEST: filters and workshop phases
select t_assert((select (api_listings(t_hash('acme-pub'), 'workshop') ->> 'total')::int) = 2, 'two workshops');
select t_assert((api_listings(t_hash('acme-pub'), 'workshop', null, null, 'upcoming') -> 'data' -> 0 ->> 'slug') = 'git-workshop', 'upcoming');
select t_assert((api_listings(t_hash('acme-pub'), 'workshop', null, null, 'past') -> 'data' -> 0 ->> 'slug') = 'old-workshop', 'past');
select t_assert((api_listings(t_hash('acme-pub'), 'workshop') -> 'data' -> 0 ->> 'slug') = 'git-workshop', 'upcoming first');
select t_assert((api_listings(t_hash('acme-pub'), null, null, null, null, 1, 1) -> 'data' -> 0) is not null, 'paging');
select t_assert((api_listing(t_hash('acme-pub'), 'git-workshop') -> 'details' ->> 'facilitator') = 'Sam', 'details served');

-- TEST: a past workshop is closed for applications
select t_assert((api_listing(t_hash('acme-pub'), 'old-workshop') ->> 'availability') = 'closed', 'closed');
select t_assert((api_listing(t_hash('acme-pub'), 'old-workshop') ->> 'accepting_applications') = 'false', 'not accepting');

-- TEST: applying to a past workshop is refused
-- EXPECT ERROR: not accepting
select api_submit_application(t_hash('acme-pub'), 'old-workshop', 'Late Person', 'late@example.com', null, '{}');

-- TEST: applying to a draft is refused
-- EXPECT ERROR: not found
select api_submit_application(t_hash('acme-pub'), 'draft-intern', 'Early Person', 'early@example.com', null, '{}');

-- TEST: applying to another organization's listing is refused
-- EXPECT ERROR: not found
select api_submit_application(t_hash('beta-sec'), 'git-workshop', 'Wrong Org', 'wrong@example.com', null, '{}');

-- TEST: an application is stored for the key's organization only
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'Ada@Example.com', '123456', '{"city":"London"}', 'https://careers.acme.com', 'c1');
select t_assert((select count(*) from listing_applications where organization_id = t_org()) = 1, 'one for acme');
select t_assert((select count(*) from listing_applications where organization_id = t_org('beta')) = 0, 'none for beta');
select t_assert((select email from listing_applications) = 'ada@example.com', 'email lowercased');
select t_assert((select answers ->> 'city' from listing_applications) = 'London', 'answers kept');

-- TEST: the same email cannot apply twice to one listing
-- EXPECT ERROR: already been used
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada', 'ada@example.com', null, '{}');
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada', 'ADA@example.com', null, '{}');

-- TEST: workshop seats run out
select api_submit_application(t_hash('acme-pub'), 'git-workshop', 'One', 'one@example.com', null, '{}');
select api_submit_application(t_hash('acme-pub'), 'git-workshop', 'Two', 'two@example.com', null, '{}');
select t_assert((api_listing(t_hash('acme-pub'), 'git-workshop') ->> 'seats_left')::int = 0, 'no seats left');
do $$ begin
  begin
    perform api_submit_application(private.hash_token((select raw from t_keys where label = 'acme-pub')), 'git-workshop', 'Three', 'three@example.com', null, '{}');
    raise exception 'ASSERT FAILED: expected the session to be full';
  exception when sqlstate 'P0403' then null;
  end;
end $$;

-- TEST: a publishable key cannot read applications
-- EXPECT ERROR: secret key
select api_applications(t_hash('acme-pub'));

-- TEST: a secret key reads only its own organization's applications
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select t_assert((api_applications(t_hash('acme-sec')) ->> 'total')::int = 1, 'acme secret sees one');
select t_assert((api_applications(t_hash('beta-sec')) ->> 'total')::int = 0, 'beta secret sees none');

-- TEST: an application is not readable through another organization's key
-- EXPECT ERROR: not found
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select api_application(t_hash('beta-sec'), (select id from listing_applications limit 1));

-- TEST: a CV cannot be attached across organizations
-- EXPECT ERROR: not found
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select api_attach_resume(t_hash('beta-sec'), (select id from listing_applications limit 1), 'abcdefghij12345', 'https://drive.google.com/file/d/abc', 'cv.pdf');

-- TEST: a CV is recorded, and a failed upload can be taken back
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select api_attach_resume(t_hash('acme-pub'), (select id from listing_applications limit 1), 'abcdefghij12345', 'https://drive.google.com/file/d/abc', 'cv.pdf');
select t_assert((select resume_url from listing_applications limit 1) = 'https://drive.google.com/file/d/abc', 'cv link saved');
select t_assert((api_applications(t_hash('acme-sec')) -> 'data' -> 0 ->> 'resume_url') is not null, 'secret key sees the link');
select api_discard_application(t_hash('acme-pub'), (select id from listing_applications limit 1));
select t_assert((select count(*) from listing_applications) = 1, 'a saved application is not discarded');

-- TEST: a half-made application is discarded
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select api_discard_application(t_hash('acme-pub'), (select id from listing_applications limit 1));
select t_assert((select count(*) from listing_applications) = 0, 'discarded');

-- TEST: a revoked key stops working at once
update api_keys set revoked_at = now() where key_hash = t_hash('acme-pub');
-- EXPECT ERROR: Invalid API key
select api_listings(t_hash('acme-pub'));

-- TEST: a suspended organization's keys stop working
-- EXPECT ERROR: turned off
update organizations set suspended_at = now() where slug = 'acme';
select api_listings(t_hash('acme-sec'));

-- TEST: HR sees applications and can decide, but not edit what was sent
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
select t_assert((select count(*) from listing_applications) = 1, 'hr sees the application');
update listing_applications set status = 'shortlisted', notes = 'Strong portfolio';
select t_assert((select status from listing_applications) = 'shortlisted', 'decided');
select t_assert((select reviewed_by from listing_applications) = '00000000-0000-0000-0000-0000000000e1', 'reviewer recorded');

-- TEST: nobody can edit what an applicant sent
-- EXPECT ERROR: cannot be edited
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
update listing_applications set full_name = 'Someone Else';

-- TEST: nobody can add an application directly
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000e1');
set local role authenticated;
insert into listing_applications (organization_id, listing_id, full_name, email)
  values (t_org(), (select id from listings where slug = 'designer' and organization_id = t_org()), 'Fake Person', 'fake@example.com');

-- TEST: an employee without the permission sees no applications and no listings
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select t_as('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select t_assert((select count(*) from listing_applications) = 0, 'no applications');
select t_assert((select count(*) from listings) = 0, 'no listings');

-- TEST: another organization's owner sees none of Acme's applications or listings
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select t_assert((select count(*) from listing_applications) = 0, 'no applications');
select t_assert((select count(*) from listings where organization_id = t_org()) = 0, 'no Acme listings');
select t_assert((select count(*) from api_keys where organization_id = t_org()) = 0, 'no Acme keys');

-- TEST: another organization's owner cannot change Acme's listing
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
update listings set title = 'Hijacked' where organization_id = t_org();
reset role;
select t_assert((select title from listings where slug = 'designer' and organization_id = t_org()) = 'Product Designer', 'unchanged');

-- TEST: another organization's owner cannot revoke Acme's key
-- EXPECT ERROR: permission
select t_as('00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select revoke_api_key(t_key_id('acme-sec'));

-- TEST: a listing's kind cannot change
-- EXPECT ERROR: kind cannot be changed
update listings set kind = 'program' where slug = 'designer' and organization_id = t_org();

-- TEST: a listing with applications cannot be deleted, only archived
select api_submit_application(t_hash('acme-pub'), 'designer', 'Ada Lovelace', 'ada@example.com', null, '{}');
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
delete from listings where slug = 'designer' and organization_id = t_org();
select t_assert((select count(*) from listings where slug = 'designer' and organization_id = t_org()) = 1, 'kept');

-- TEST: a published workshop needs a date
-- EXPECT ERROR: check
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into listings (organization_id, kind, slug, title, summary, status) values (t_org(), 'workshop', 'dateless', 'Dateless', 'x', 'published');

-- TEST: new permissions reached the Administrator and the program manager
select t_assert((select count(*) from role_permissions rp join roles r on r.id = rp.role_id
                  where r.organization_id = t_org() and r.key = 'admin' and rp.permission_key in ('opportunities.manage', 'opportunities.applications', 'api_keys.manage')) = 3, 'admin');
select t_assert((select count(*) from role_permissions rp join roles r on r.id = rp.role_id
                  where r.organization_id = t_org() and r.key = 'program_manager' and rp.permission_key like 'opportunities.%') = 2, 'program manager');
select t_assert((select count(*) from role_permissions rp join roles r on r.id = rp.role_id
                  where r.organization_id = t_org() and r.key = 'employee' and rp.permission_key like 'opportunities.%') = 0, 'employee has none');

-- TEST: authentication checks the website a publishable key is used from
select t_assert((api_authenticate(t_hash('acme-pub'), 'read', null) ->> 'organization_slug') = 'acme', 'server use has no origin');
select t_assert((api_authenticate(t_hash('acme-pub'), 'read', 'https://careers.acme.com') ->> 'kind') = 'publishable', 'listed origin');

-- TEST: a website that isn't on the key's list is refused
-- EXPECT ERROR: can't be used from that website
select api_authenticate(t_hash('acme-pub'), 'read', 'https://evil.example.com');

-- TEST: a secret key is refused when it arrives from a browser
-- EXPECT ERROR: never in a web page
select api_authenticate(t_hash('acme-sec'), 'applications', 'https://careers.acme.com');

-- TEST: publishable keys cannot authenticate for applications
-- EXPECT ERROR: secret key
select api_authenticate(t_hash('acme-pub'), 'applications', null);

-- TEST: authentication fills in last_used_at
select api_authenticate(t_hash('acme-sec'), 'read', null);
select t_assert((select last_used_at from api_keys where key_hash = t_hash('acme-sec')) is not null, 'last used recorded');

-- TEST: certificates: setup issued by Acme and Beta (committed)
select t_as('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
insert into certificate_templates (organization_id, name, html) values (t_org(), 'Plain', '<p>{{recipient_name}} {{certificate_id}}</p>');
insert into certificates (organization_id, user_id, template_id, title, recipient_name)
  values (t_org(), '00000000-0000-0000-0000-0000000000a1', (select id from certificate_templates where organization_id = t_org()), 'Certificate of Completion', 'Ada Lovelace');
reset role;
select set_config('request.jwt.claims', '', false);
select attach_certificate_file((select id from certificates where recipient_name = 'Ada Lovelace'), 'acme-file-0001', 'https://drive.google.com/file/d/acme-file-0001/view');
create table public.t_codes as select verification_code as code from certificates;
commit;

-- TEST: a key verifies its own organization's certificate
select t_assert((api_certificate(t_hash('acme-sec'), (select lower(code) from t_codes)) ->> 'status') = 'valid', 'valid, any case');
select t_assert((api_certificate(t_hash('acme-sec'), (select code from t_codes)) ->> 'issued_by') = 'Acme', 'issuer');
select t_assert((api_certificate(t_hash('acme-sec'), (select code from t_codes)) ->> 'file_id') = 'acme-file-0001', 'file for the server');

-- TEST: another organization's key cannot find it
select t_assert(api_certificate(t_hash('beta-sec'), (select code from t_codes)) is null, 'not found for Beta');

-- TEST: an ID that isn't one finds nothing
select t_assert(api_certificate(t_hash('acme-sec'), 'not-a-code') is null, 'bad format');
select t_assert(api_certificate(t_hash('acme-sec'), 'TG-0000-0000-0000') is null, 'unknown');

-- TEST: a revoked certificate is reported and gives no file
update certificates set revoked_at = now(), revoked_reason = 'mistake';
select t_assert((api_certificate(t_hash('acme-sec'), (select code from t_codes)) ->> 'status') = 'revoked', 'revoked');
select t_assert((api_certificate(t_hash('acme-sec'), (select code from t_codes)) ->> 'file_id') is null, 'no file');
select t_assert((api_certificate(t_hash('acme-sec'), (select code from t_codes)) ->> 'has_file') = 'false', 'has_file false');

-- TEST: guessing is rate limited per visitor
do $$
declare i integer;
begin
  for i in 1..61 loop
    perform api_certificate(private.hash_token((select raw from t_keys where label = 'acme-sec')), 'TG-0000-0000-0000', 'same-visitor');
  end loop;
  raise exception 'ASSERT FAILED: expected a rate limit';
exception when sqlstate 'P0429' then null;
end $$;

-- TEST: the old anonymous lookup is closed
-- EXPECT ERROR: permission denied
set local role anon;
select verify_certificate('TG-0000-0000-0000');

-- TEST: the certificate functions cannot be called by a browser session
-- EXPECT ERROR: permission denied
select t_as('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select api_certificate('x', 'TG-0000-0000-0000');
