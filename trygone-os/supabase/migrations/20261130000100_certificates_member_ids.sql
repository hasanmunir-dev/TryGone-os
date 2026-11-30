-- =============================================================================
-- TryGone OS — 20261130000100 Member IDs and certificates
--
-- Requires 20261112000100 … 20261129000800.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Member IDs. Every internal member gets a plain number, counted per
--    organization from 101. It never changes, whatever happens to their roles,
--    and is never given to anyone else. Clients don't get one.
-- -----------------------------------------------------------------------------
alter table public.organization_memberships add column if not exists member_number integer
  check (member_number > 0);
create unique index if not exists organization_memberships_member_number
  on public.organization_memberships (organization_id, member_number);

create table if not exists private.member_counters (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  last_number     integer not null
);

-- Only the database writes a member ID.
create or replace function private.guard_member_number()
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
    new.member_number := null;
  elsif new.member_number is distinct from old.member_number then
    raise exception 'A member ID cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists organization_memberships_member_number_guard on public.organization_memberships;
create trigger organization_memberships_member_number_guard
  before insert or update on public.organization_memberships
  for each row execute function private.guard_member_number();

create or replace function private.assign_member_number(p_membership uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org    uuid;
  v_number integer;
  v_before text := coalesce(current_setting('trygone.trusted', true), '');
begin
  select organization_id into v_org from public.organization_memberships
   where id = p_membership and member_number is null
     for update;
  if v_org is null then
    return;
  end if;
  insert into private.member_counters as c (organization_id, last_number) values (v_org, 101)
  on conflict (organization_id) do update set last_number = c.last_number + 1
  returning last_number into v_number;
  -- Callers may already be in a trusted block: put the setting back as it was.
  perform set_config('trygone.trusted', 'on', true);
  update public.organization_memberships set member_number = v_number where id = p_membership;
  perform set_config('trygone.trusted', v_before, true);
end;
$$;
revoke execute on function private.assign_member_number(uuid) from public, authenticated;

-- Numbered as soon as they hold a role that isn't a client role.
create or replace function private.number_new_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.roles r where r.id = new.role_id and not r.is_external) then
    perform private.assign_member_number(new.membership_id);
  end if;
  return null;
end;
$$;
drop trigger if exists membership_roles_member_number on public.membership_roles;
create trigger membership_roles_member_number after insert on public.membership_roles
  for each row execute function private.number_new_member();

-- Existing people, in the order they joined.
do $$
declare
  v_id uuid;
begin
  for v_id in
    select m.id from public.organization_memberships m
     where m.member_number is null
       and exists (select 1 from public.membership_roles mr
                   join public.roles r on r.id = mr.role_id
                   where mr.membership_id = m.id and not r.is_external)
     order by m.organization_id, m.joined_at, m.id
  loop
    perform private.assign_member_number(v_id);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Certificates are PNG files kept in Google Drive. A row is created first
--    (which fixes its ID), the app renders and uploads the image, and the
--    server then records the file. Until then it isn't published.
-- -----------------------------------------------------------------------------
alter table public.certificates
  add column if not exists drive_file_id text check (drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  add column if not exists drive_url     text check (drive_url like 'https://%');
create index if not exists certificates_org_issued_idx on public.certificates (organization_id, issued_at desc);

-- What was issued stays as issued: afterwards it can only be revoked.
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
    new.drive_file_id := null;
    new.drive_url := null;
    new.revoked_at := null;
    new.revoked_reason := null;
    new.issued_at := now();
    new.issued_by := (select auth.uid());
    return new;
  end if;
  if (new.organization_id, new.user_id, new.verification_code, new.kind, new.title, new.recipient_name,
      new.issued_at, new.expires_at, new.metadata, new.drive_file_id, new.drive_url, new.pdf_path)
     is distinct from
     (old.organization_id, old.user_id, old.verification_code, old.kind, old.title, old.recipient_name,
      old.issued_at, old.expires_at, old.metadata, old.drive_file_id, old.drive_url, old.pdf_path) then
    raise exception 'An issued certificate cannot be edited' using errcode = '42501';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'A revoked certificate stays revoked' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists certificates_guard on public.certificates;
create trigger certificates_guard before insert or update on public.certificates
  for each row execute function private.guard_certificate();

-- Called by the server once the image is in Drive. Not callable by users, so a
-- certificate can't be pointed at some other file.
create or replace function public.attach_certificate_file(p_certificate_id uuid, p_file_id text, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.certificates set drive_file_id = p_file_id, drive_url = p_url
   where id = p_certificate_id and drive_file_id is null and revoked_at is null;
  if not found then
    raise exception 'This certificate already has a file, or no longer exists' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.attach_certificate_file(uuid, text, text) from public, anon, authenticated;
grant execute on function public.attach_certificate_file(uuid, text, text) to service_role;

-- The holder is told once there is something to open, not before.
drop trigger if exists certificates_notify on public.certificates;
create or replace function private.notify_certificate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
begin
  select slug into v_slug from public.organizations where id = new.organization_id;
  perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.certificate_issued',
    'Certificate issued: ' || new.title, new.metadata ->> 'programName', '/o/' || v_slug || '/certificates',
    jsonb_build_object('certificate_id', new.id, 'verification_code', new.verification_code),
    'CERTIFICATE_ISSUED', 'certificate:' || new.id);
  return null;
end;
$$;
create trigger certificates_notify after update of drive_file_id on public.certificates
  for each row when (old.drive_file_id is null and new.drive_file_id is not null)
  execute function private.notify_certificate();

-- Colleagues see published certificates on each other's profiles.
drop policy if exists "certificates: colleagues read published" on public.certificates;
create policy "certificates: colleagues read published" on public.certificates for select to authenticated
  using (drive_file_id is not null and revoked_at is null
         and organization_id in (select private.my_org_ids()));

-- An upload that failed can be cleared away. Published ones are revoked instead.
drop policy if exists "certificates: remove unfinished" on public.certificates;
create policy "certificates: remove unfinished" on public.certificates for delete to authenticated
  using (drive_file_id is null
         and organization_id in (select private.orgs_with_permission('certificates.issue')));

-- Public verification. The file is only given out while the certificate holds.
create or replace function public.verify_certificate(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'verification_code', c.verification_code,
           'recipient_name', c.recipient_name,
           'title', c.title,
           'kind', c.kind,
           'program_title', coalesce(p.title, c.metadata ->> 'programName'),
           'organization_name', o.name,
           'completion_date', c.metadata ->> 'date',
           'issued_at', c.issued_at,
           'expires_at', c.expires_at,
           'status', s.status,
           'file_id', case when s.status = 'valid' then c.drive_file_id end
         )
    from public.certificates c
    join public.organizations o on o.id = c.organization_id
    left join public.programs p on p.id = c.program_id
    cross join lateral (select case when c.revoked_at is not null then 'revoked'
                                    when c.expires_at is not null and c.expires_at < now() then 'expired'
                                    else 'valid' end as status) s
   where c.verification_code = upper(trim(p_code))
     and c.drive_file_id is not null;
$$;
revoke execute on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated;
