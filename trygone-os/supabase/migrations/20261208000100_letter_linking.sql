-- =============================================================================
-- Linking letters to the people they were written for.
--
-- A letter to someone without an account had no way to reach them once they
-- joined. Now:
--   * such a letter can carry their email address. When a member of the
--     organization has that address (confirmed), the letter becomes theirs:
--     at once, or when they accept their invitation.
--   * HR can link any unlinked letter to a member by hand.
-- A letter is linked once. Nothing else about an issued letter changes.
-- =============================================================================

alter table public.certificates add column if not exists recipient_email text
  check (recipient_email is null
         or (recipient_email = lower(recipient_email) and char_length(recipient_email) <= 320
             and recipient_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

create index if not exists certificates_unlinked_email on public.certificates (organization_id, recipient_email)
  where user_id is null and recipient_email is not null;

-- -----------------------------------------------------------------------------
-- The guard, as before, and: the email is tidied on issue, a member with that
-- address gets the letter straight away, and the address can't be edited later.
-- -----------------------------------------------------------------------------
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
    new.recipient_email := nullif(lower(btrim(new.recipient_email)), '');
    if v_type = 'certificate' or new.user_id is not null then
      new.recipient_email := null;
    end if;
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
    else
      if coalesce(btrim(new.recipient_name), '') = '' then
        raise exception 'Enter the recipient''s name' using errcode = '22023';
      end if;
      if new.recipient_email is not null then
        select m.user_id into new.user_id
          from public.organization_memberships m
          join auth.users u on u.id = m.user_id
         where m.organization_id = new.organization_id and m.status = 'active' and m.member_number is not null
           and lower(u.email) = new.recipient_email and u.email_confirmed_at is not null;
      end if;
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
      new.recipient_email, new.issued_at, new.expires_at, new.metadata, new.drive_file_id, new.drive_url,
      new.pdf_path, new.template_id, new.document_type)
     is distinct from
     (old.organization_id, old.user_id, old.verification_code, old.kind, old.title, old.recipient_name,
      old.recipient_email, old.issued_at, old.expires_at, old.metadata, old.drive_file_id, old.drive_url,
      old.pdf_path, old.template_id, old.document_type) then
    raise exception 'An issued document cannot be edited' using errcode = '42501';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'A revoked document stays revoked' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Giving an unlinked letter to a member. Callers decide who may.
-- -----------------------------------------------------------------------------
create or replace function private.give_letter(p_certificate_id uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row   public.certificates;
  v_slug  text;
  -- Put back afterwards: accepting an invitation is already trusted.
  v_was   text := coalesce(current_setting('trygone.trusted', true), '');
begin
  perform private.set_trusted(true);
  update public.certificates set user_id = p_user
   where id = p_certificate_id and user_id is null and document_type <> 'certificate' and revoked_at is null
  returning * into v_row;
  perform private.set_trusted(v_was = 'on');

  if v_row.id is not null and v_row.drive_file_id is not null
     and exists (select 1 from public.organization_memberships m
                 where m.organization_id = v_row.organization_id and m.user_id = p_user and m.status = 'active') then
    select slug into v_slug from public.organizations where id = v_row.organization_id;
    perform private.notify(p_user, v_row.organization_id, 'hr', 'hr.letter_issued',
      'Your letter is here: ' || v_row.title, v_row.metadata ->> 'programName', '/o/' || v_slug || '/letters',
      jsonb_build_object('certificate_id', v_row.id, 'verification_code', v_row.verification_code));
  end if;
end;
$$;
revoke execute on function private.give_letter(uuid, uuid) from public, anon, authenticated;

-- When someone becomes a member (or comes back), letters sent to their
-- confirmed address become theirs. Clients have no member ID and get none.
create or replace function private.link_letters_to_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select c.id
      from public.certificates c
      join auth.users u on u.id = new.user_id and u.email_confirmed_at is not null
     where c.organization_id = new.organization_id and c.user_id is null and c.revoked_at is null
       and c.recipient_email = lower(u.email)
  loop
    perform private.give_letter(v_id, new.user_id);
  end loop;
  return null;
end;
$$;

drop trigger if exists organization_memberships_zz_letters on public.organization_memberships;
create trigger organization_memberships_zz_letters
  after update of member_number, status on public.organization_memberships
  for each row
  when (new.status = 'active' and new.member_number is not null
        and (old.member_number is null or old.status is distinct from 'active'))
  execute function private.link_letters_to_member();

-- -----------------------------------------------------------------------------
-- By hand, for HR.
-- -----------------------------------------------------------------------------
create or replace function public.link_letter(p_certificate_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.certificates;
begin
  select * into v_row from public.certificates where id = p_certificate_id for update;
  -- The same answer for a missing letter and someone else's.
  if v_row.id is null or v_row.document_type = 'certificate'
     or v_row.organization_id not in (select private.orgs_with_permission('hr.manage')) then
    raise exception 'You cannot link this letter' using errcode = '42501';
  end if;
  if v_row.user_id is not null then
    raise exception 'This letter is already linked to someone' using errcode = '22023';
  end if;
  if v_row.revoked_at is not null then
    raise exception 'This letter was revoked' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organization_memberships m
                 where m.organization_id = v_row.organization_id and m.user_id = p_user_id
                   and m.member_number is not null) then
    raise exception 'That person is not a member of the organization' using errcode = '22023';
  end if;
  perform private.give_letter(p_certificate_id, p_user_id);
end;
$$;
revoke execute on function public.link_letter(uuid, uuid) from public, anon;
grant execute on function public.link_letter(uuid, uuid) to authenticated;
