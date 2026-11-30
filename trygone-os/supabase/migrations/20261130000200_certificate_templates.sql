-- =============================================================================
-- TryGone OS — 20261130000200 Certificate templates
--
-- Requires 20261130000100.
--
-- Every organization has its own certificate templates. Nobody else can see
-- or use them. TryGone's built-in design belongs to TryGone alone.
-- =============================================================================

create table if not exists public.certificate_templates (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 2 and 60),
  -- 'html': uploaded by the organization. 'builtin': drawn by the app.
  kind            text not null default 'html' check (kind in ('builtin', 'html')),
  builtin_key     text check (builtin_key in ('trygone-editorial')),
  page_size       text not null default 'a4-landscape'
                  check (page_size in ('a4-landscape', 'a4-portrait', 'letter-landscape', 'letter-portrait')),
  html            text check (octet_length(html) <= 3145728),
  -- [{ key, label, type, default, required }] for the {{variables}} filled in
  -- when generating.
  variables       jsonb not null default '[]'::jsonb
                  check (jsonb_typeof(variables) = 'array' and octet_length(variables::text) <= 65536),
  created_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz,
  unique (id, organization_id),
  constraint certificate_templates_content check (
    (kind = 'builtin' and builtin_key is not null and html is null)
    or (kind = 'html' and builtin_key is null and html is not null
        -- Without these a certificate couldn't be told apart or verified.
        and html ~* '\{\{\s*recipient_name\s*\}\}'
        and html ~* '\{\{\s*certificate_id\s*\}\}')
  )
);
create unique index if not exists certificate_templates_builtin
  on public.certificate_templates (organization_id, builtin_key);
create unique index if not exists certificate_templates_name
  on public.certificate_templates (organization_id, lower(btrim(name))) where archived_at is null;

drop trigger if exists certificate_templates_updated_at on public.certificate_templates;
create trigger certificate_templates_updated_at before update on public.certificate_templates
  for each row execute function private.set_updated_at();
drop trigger if exists certificate_templates_lock_org on public.certificate_templates;
create trigger certificate_templates_lock_org before update on public.certificate_templates
  for each row execute function private.lock_organization_id();

-- Built-in designs are handed out by the database owner only.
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
  return new;
end;
$$;
drop trigger if exists certificate_templates_guard on public.certificate_templates;
create trigger certificate_templates_guard before insert or update on public.certificate_templates
  for each row execute function private.guard_certificate_template();

alter table public.certificate_templates enable row level security;
drop policy if exists "certificate_templates: issuers and managers read" on public.certificate_templates;
create policy "certificate_templates: issuers and managers read" on public.certificate_templates
  for select to authenticated
  using (organization_id in (select private.orgs_with_permission('certificates.issue'))
         or organization_id in (select private.orgs_with_permission('org.manage')));
drop policy if exists "certificate_templates: managers add" on public.certificate_templates;
create policy "certificate_templates: managers add" on public.certificate_templates
  for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('org.manage')));
drop policy if exists "certificate_templates: managers change" on public.certificate_templates;
create policy "certificate_templates: managers change" on public.certificate_templates
  for update to authenticated
  using (organization_id in (select private.orgs_with_permission('org.manage')))
  with check (organization_id in (select private.orgs_with_permission('org.manage')));

-- Templates are archived, never deleted: certificates point at them.
revoke all on public.certificate_templates from anon, authenticated;
grant select, insert, update on public.certificate_templates to authenticated;
grant all on public.certificate_templates to service_role;

-- -----------------------------------------------------------------------------
-- Certificates remember their template, and it must be the organization's own.
-- -----------------------------------------------------------------------------
alter table public.certificates add column if not exists template_id uuid;
alter table public.certificates drop constraint if exists certificates_template_same_org;
alter table public.certificates add constraint certificates_template_same_org
  foreign key (template_id, organization_id) references public.certificate_templates (id, organization_id);

insert into public.certificate_templates (organization_id, name, kind, builtin_key)
select o.id, 'TryGone Editorial', 'builtin', 'trygone-editorial'
  from public.organizations o
 where o.slug = 'trygone'
on conflict do nothing;

-- What was issued before templates existed used that design.
update public.certificates c set template_id = t.id
  from public.certificate_templates t
 where c.template_id is null and t.organization_id = c.organization_id
   and t.builtin_key = 'trygone-editorial';

create or replace function private.guard_certificate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.organization_memberships m
                   where m.organization_id = new.organization_id and m.user_id = new.user_id
                     and m.status = 'active' and m.member_number is not null) then
      raise exception 'Certificates are for members of the organization' using errcode = '22023';
    end if;
    if not exists (select 1 from public.certificate_templates t
                   where t.id = new.template_id and t.organization_id = new.organization_id
                     and t.archived_at is null) then
      raise exception 'Choose one of your organization''s certificate templates' using errcode = '22023';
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
      new.issued_at, new.expires_at, new.metadata, new.drive_file_id, new.drive_url, new.pdf_path, new.template_id)
     is distinct from
     (old.organization_id, old.user_id, old.verification_code, old.kind, old.title, old.recipient_name,
      old.issued_at, old.expires_at, old.metadata, old.drive_file_id, old.drive_url, old.pdf_path, old.template_id) then
    raise exception 'An issued certificate cannot be edited' using errcode = '42501';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'A revoked certificate stays revoked' using errcode = '42501';
  end if;
  return new;
end;
$$;
