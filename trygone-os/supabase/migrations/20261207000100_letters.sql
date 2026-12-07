-- =============================================================================
-- TryGone OS — 20261207000100 Offer letters and experience letters
--
-- Requires 20261203000100.
--
-- Letters work like certificates: an organization's template, an ID, a file in
-- Drive, revocation and verification. They share the two tables, told apart by
-- document_type. What differs:
--   * Letters can hold salaries, so only HR (hr.manage) and the person named
--     see them. Colleagues don't.
--   * A letter can be for someone with no account (a candidate), so user_id may
--     be empty.
--   * Their files are private in Drive and never given out through the API.
-- =============================================================================

alter table public.certificate_templates
  add column if not exists document_type text not null default 'certificate'
  check (document_type in ('certificate', 'offer_letter', 'experience_letter'));

alter table public.certificate_templates drop constraint if exists certificate_templates_builtin_key_check;
alter table public.certificate_templates add constraint certificate_templates_builtin_key_check
  check (builtin_key in ('trygone-editorial', 'trygone-offer-letter', 'trygone-experience-letter'));

-- {{document_id}} is another name for {{certificate_id}}, which reads oddly in a letter.
alter table public.certificate_templates drop constraint if exists certificate_templates_content;
alter table public.certificate_templates add constraint certificate_templates_content check (
  (kind = 'builtin' and builtin_key is not null and html is null)
  or (kind = 'html' and builtin_key is null and html is not null
      and html ~* '\{\{\s*recipient_name\s*\}\}'
      and html ~* '\{\{\s*(certificate_id|document_id)\s*\}\}')
);

-- What a template makes never changes: issued documents point at it.
create or replace function private.guard_certificate_template()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if new.kind <> 'html' or (tg_op = 'UPDATE' and old.kind <> 'html') then
    raise exception 'Built-in designs cannot be added or changed' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.document_type <> old.document_type then
    raise exception 'A template cannot change what it makes' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Certificate templates: issuers and organization managers.
-- Letter templates: HR and organization managers.
drop policy if exists "certificate_templates: issuers and managers read" on public.certificate_templates;
create policy "certificate_templates: issuers and managers read" on public.certificate_templates
  for select to authenticated
  using (organization_id in (select private.orgs_with_permission('org.manage'))
         or (document_type = 'certificate'
             and organization_id in (select private.orgs_with_permission('certificates.issue')))
         or (document_type <> 'certificate'
             and organization_id in (select private.orgs_with_permission('hr.manage'))));
drop policy if exists "certificate_templates: managers add" on public.certificate_templates;
create policy "certificate_templates: managers add" on public.certificate_templates
  for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('org.manage'))
              or (document_type <> 'certificate'
                  and organization_id in (select private.orgs_with_permission('hr.manage'))));
drop policy if exists "certificate_templates: managers change" on public.certificate_templates;
create policy "certificate_templates: managers change" on public.certificate_templates
  for update to authenticated
  using (organization_id in (select private.orgs_with_permission('org.manage'))
         or (document_type <> 'certificate'
             and organization_id in (select private.orgs_with_permission('hr.manage'))))
  with check (organization_id in (select private.orgs_with_permission('org.manage'))
              or (document_type <> 'certificate'
                  and organization_id in (select private.orgs_with_permission('hr.manage'))));

-- -----------------------------------------------------------------------------
-- Issued documents
-- -----------------------------------------------------------------------------
alter table public.certificates
  add column if not exists document_type text not null default 'certificate'
  check (document_type in ('certificate', 'offer_letter', 'experience_letter'));
alter table public.certificates alter column user_id drop not null;
alter table public.certificates drop constraint if exists certificates_recipient;
alter table public.certificates add constraint certificates_recipient
  check (user_id is not null or document_type <> 'certificate');

create or replace function private.guard_certificate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
begin
  if private.is_trusted() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    select t.document_type into v_type from public.certificate_templates t
     where t.id = new.template_id and t.organization_id = new.organization_id and t.archived_at is null;
    if v_type is null then
      raise exception 'Choose one of your organization''s templates' using errcode = '22023';
    end if;
    -- Taken from the template, so the permission checked below can't be chosen.
    new.document_type := v_type;
    if v_type = 'certificate' then
      if not exists (select 1 from public.organization_memberships m
                     where m.organization_id = new.organization_id and m.user_id = new.user_id
                       and m.status = 'active' and m.member_number is not null) then
        raise exception 'Certificates are for members of the organization' using errcode = '22023';
      end if;
    elsif new.user_id is not null then
      -- Letters also go to people who have left.
      if not exists (select 1 from public.organization_memberships m
                     where m.organization_id = new.organization_id and m.user_id = new.user_id
                       and m.member_number is not null) then
        raise exception 'That person is not a member of the organization' using errcode = '22023';
      end if;
    elsif coalesce(btrim(new.recipient_name), '') = '' then
      raise exception 'Enter the recipient''s name' using errcode = '22023';
    end if;
    new.drive_file_id := null;
    new.drive_url := null;
    new.revoked_at := null;
    new.revoked_reason := null;
    new.issued_at := now();
    new.issued_by := (select auth.uid());
    return new;
  end if;
  if (new.organization_id, new.user_id, new.verification_code, new.kind, new.title, new.recipient_name,
      new.issued_at, new.expires_at, new.metadata, new.drive_file_id, new.drive_url, new.pdf_path,
      new.template_id, new.document_type)
     is distinct from
     (old.organization_id, old.user_id, old.verification_code, old.kind, old.title, old.recipient_name,
      old.issued_at, old.expires_at, old.metadata, old.drive_file_id, old.drive_url, old.pdf_path,
      old.template_id, old.document_type) then
    raise exception 'An issued document cannot be edited' using errcode = '42501';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'A revoked document stays revoked' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop policy if exists "certificates: holder and academy read" on public.certificates;
create policy "certificates: holder and academy read" on public.certificates for select to authenticated
  using (user_id = (select auth.uid())
         or (document_type = 'certificate'
             and (organization_id in (select private.orgs_with_permission('academy.view_all'))
                  or organization_id in (select private.orgs_with_permission('certificates.issue'))))
         or (document_type <> 'certificate'
             and organization_id in (select private.orgs_with_permission('hr.manage'))));

drop policy if exists "certificates: colleagues read published" on public.certificates;
create policy "certificates: colleagues read published" on public.certificates for select to authenticated
  using (document_type = 'certificate' and drive_file_id is not null and revoked_at is null
         and organization_id in (select private.my_org_ids()));

drop policy if exists "certificates: issue" on public.certificates;
create policy "certificates: issue" on public.certificates for insert to authenticated
  with check ((document_type = 'certificate'
               and organization_id in (select private.orgs_with_permission('certificates.issue')))
              or (document_type <> 'certificate'
                  and organization_id in (select private.orgs_with_permission('hr.manage'))));

drop policy if exists "certificates: revoke" on public.certificates;
create policy "certificates: revoke" on public.certificates for update to authenticated
  using ((document_type = 'certificate'
          and organization_id in (select private.orgs_with_permission('certificates.issue')))
         or (document_type <> 'certificate'
             and organization_id in (select private.orgs_with_permission('hr.manage'))))
  with check ((document_type = 'certificate'
               and organization_id in (select private.orgs_with_permission('certificates.issue')))
              or (document_type <> 'certificate'
                  and organization_id in (select private.orgs_with_permission('hr.manage'))));

drop policy if exists "certificates: remove unfinished" on public.certificates;
create policy "certificates: remove unfinished" on public.certificates for delete to authenticated
  using (drive_file_id is null
         and ((document_type = 'certificate'
               and organization_id in (select private.orgs_with_permission('certificates.issue')))
              or (document_type <> 'certificate'
                  and organization_id in (select private.orgs_with_permission('hr.manage')))));

-- -----------------------------------------------------------------------------
-- Telling the holder, if they have an account
-- -----------------------------------------------------------------------------
create or replace function private.notify_certificate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
begin
  if new.user_id is null then
    return null;
  end if;
  select slug into v_slug from public.organizations where id = new.organization_id;
  if new.document_type = 'certificate' then
    perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.certificate_issued',
      'Certificate issued: ' || new.title, new.metadata ->> 'programName', '/o/' || v_slug || '/certificates',
      jsonb_build_object('certificate_id', new.id, 'verification_code', new.verification_code),
      'CERTIFICATE_ISSUED', 'certificate:' || new.id);
  elsif exists (select 1 from public.organization_memberships m
                where m.organization_id = new.organization_id and m.user_id = new.user_id and m.status = 'active') then
    perform private.notify(new.user_id, new.organization_id, 'hr', 'hr.letter_issued',
      'Letter issued: ' || new.title, new.metadata ->> 'programName', '/o/' || v_slug || '/letters',
      jsonb_build_object('certificate_id', new.id, 'verification_code', new.verification_code));
  end if;
  return null;
end;
$$;

create or replace function private.notify_certificate_revoked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_letter boolean := new.document_type <> 'certificate';
begin
  if new.revoked_at is not null and old.revoked_at is null and new.user_id is not null
     and exists (select 1 from public.organization_memberships m
                 where m.organization_id = new.organization_id and m.user_id = new.user_id and m.status = 'active') then
    perform private.notify(new.user_id, new.organization_id,
      (case when v_letter then 'hr' else 'academy' end)::public.notification_category,
      case when v_letter then 'hr.letter_revoked' else 'academy.certificate_revoked' end,
      case when v_letter then 'A letter was revoked' else 'A certificate was revoked' end,
      new.title, '/account/work', jsonb_build_object('certificate_id', new.id));
  end if;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Verification: a website can confirm a letter is genuine, but never gets it.
-- -----------------------------------------------------------------------------
create or replace function public.api_certificate(p_hash text, p_code text, p_client text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key  public.api_keys := private.api_key(p_hash, 'read');
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
  v_row  jsonb;
begin
  -- Certificate IDs must not be guessable by trying them: a few lookups per visitor.
  -- Returns null when there is no such certificate in the key's organization.
  perform private.check_rate_limit('verify:' || v_key.id || ':' || coalesce(nullif(p_client, ''), 'unknown'), 60, interval '1 hour');

  -- A miss answers null instead of raising: a raised error would roll back the
  -- count above, and misses are exactly what the limit is for.
  if v_code !~ '^TG-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' then
    return null;
  end if;

  select jsonb_build_object(
           'code', c.verification_code,
           'type', c.document_type,
           'recipient_name', c.recipient_name,
           'title', c.title,
           'kind', c.kind,
           'program', coalesce(p.title, c.metadata ->> 'programName'),
           'issued_by', o.name,
           'completion_date', c.metadata ->> 'date',
           'issued_at', c.issued_at,
           'expires_at', c.expires_at,
           'status', s.status,
           'has_file', s.status = 'valid' and c.document_type = 'certificate',
           -- for the server: never sent on to the website
           'file_id', case when s.status = 'valid' and c.document_type = 'certificate' then c.drive_file_id end)
    into v_row
    from public.certificates c
    join public.organizations o on o.id = c.organization_id
    left join public.programs p on p.id = c.program_id
    cross join lateral (select case when c.revoked_at is not null then 'revoked'
                                    when c.expires_at is not null and c.expires_at < now() then 'expired'
                                    else 'valid' end as status) s
   where c.verification_code = v_code
     and c.organization_id = v_key.organization_id
     and c.drive_file_id is not null;

  return v_row;
end;
$$;
revoke execute on function public.api_certificate(text, text, text) from public, anon, authenticated;
grant execute on function public.api_certificate(text, text, text) to service_role;

-- TryGone's own letter designs, drawn by the app. TryGone only.
insert into public.certificate_templates (organization_id, name, kind, builtin_key, page_size, document_type)
select o.id, d.name, 'builtin', d.key, 'a4-portrait', d.type
  from public.organizations o
 cross join (values
   ('TryGone Offer Letter', 'trygone-offer-letter', 'offer_letter'),
   ('TryGone Experience Letter', 'trygone-experience-letter', 'experience_letter')
 ) as d(name, key, type)
 where o.slug = 'trygone'
on conflict do nothing;
