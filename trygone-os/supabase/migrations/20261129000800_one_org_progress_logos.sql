-- =============================================================================
-- TryGone OS — 20261129000800 One organization per account, live progress for
-- clients, organization logos
--
-- Requires 20261129000100 … 000700.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. An account is part of one organization at most. Super admins too: they
--    open other organizations through platform access, without joining them.
--    Removed memberships and archived organizations don't count.
-- -----------------------------------------------------------------------------
create or replace function private.guard_one_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'removed' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'removed' and old.user_id = new.user_id then
    return new; -- already counted
  end if;
  -- Two invitations accepted at the same moment must not both get through.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('one_org:' || new.user_id::text));
  if exists (select 1 from public.organization_memberships m
             join public.organizations o on o.id = m.organization_id and o.deleted_at is null
             where m.user_id = new.user_id
               and m.organization_id <> new.organization_id
               and m.status <> 'removed') then
    raise exception 'This account already belongs to another organization. An account can be part of only one.'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists organization_memberships_one_org on public.organization_memberships;
create trigger organization_memberships_one_org before insert or update on public.organization_memberships
  for each row execute function private.guard_one_organization();

-- Restoring an archived organization must not give anyone a second one.
create or replace function private.guard_organization_restore()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if old.deleted_at is not null and new.deleted_at is null then
    select count(*) into v_count
      from public.organization_memberships mine
     where mine.organization_id = new.id and mine.status <> 'removed'
       and exists (select 1 from public.organization_memberships m
                   join public.organizations o on o.id = m.organization_id and o.deleted_at is null
                   where m.user_id = mine.user_id and m.organization_id <> new.id and m.status <> 'removed');
    if v_count > 0 then
      raise exception '% of its members now belong to another organization. Remove them there or here first.', v_count
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists organizations_guard_restore on public.organizations;
create trigger organizations_guard_restore before update of deleted_at on public.organizations
  for each row execute function private.guard_organization_restore();

-- A super admin who already has an organization creates new ones without
-- joining them, then invites the owner.
create or replace function public.create_organization(p_name text, p_slug text)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_super boolean;
  v_has   boolean;
  v_org   public.organizations;
  v_membership uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  v_super := private.is_super_admin();
  v_has := exists (select 1 from public.organization_memberships m
                   join public.organizations o on o.id = m.organization_id and o.deleted_at is null
                   where m.user_id = v_user and m.status <> 'removed');
  if not v_super then
    if not coalesce((select open_organization_creation from private.app_settings), false) then
      raise exception 'Only TryGone can create organizations. Ask for an invitation.' using errcode = '42501';
    end if;
    if v_has or exists (select 1 from public.organizations o
                        where o.deleted_at is null and (o.created_by = v_user or private.user_is_owner(v_user, o.id))) then
      raise exception 'You can only create one organization' using errcode = '42501';
    end if;
  end if;
  perform private.check_rate_limit('create_org:' || v_user, 20, interval '1 hour');
  perform private.set_trusted(true);

  insert into public.organizations (name, slug, created_by)
  values (trim(p_name), lower(trim(p_slug)), v_user)
  returning * into v_org;

  insert into public.organization_settings (organization_id) values (v_org.id);
  perform private.seed_default_roles(v_org.id);

  if not v_has then
    insert into public.organization_memberships (organization_id, user_id)
    values (v_org.id, v_user)
    returning id into v_membership;

    insert into public.membership_roles (membership_id, role_id, organization_id, assigned_by)
    select v_membership, r.id, v_org.id, v_user
    from public.roles r where r.organization_id = v_org.id and r.key = 'owner';
  end if;

  perform private.set_trusted(false);
  return v_org;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Live progress. The full project feed names staff, so clients can't join
--    it. This one carries only where each task stands, and everyone on the
--    project may listen.
-- -----------------------------------------------------------------------------
create or replace function private.broadcast_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.tasks := coalesce(new, old);
begin
  perform realtime.send(
    jsonb_build_object(
      'id', v_row.id,
      'status_id', v_row.status_id,
      'position', v_row.position,
      'parent_id', v_row.parent_id,
      'completed_at', v_row.completed_at,
      'removed', tg_op = 'DELETE' or v_row.deleted_at is not null
    ),
    'task',
    'progress:' || v_row.project_id,
    true
  );
  return null;
end;
$$;
drop trigger if exists tasks_progress on public.tasks;
create trigger tasks_progress after insert or update or delete on public.tasks
  for each row execute function private.broadcast_progress();

create or replace function private.can_join_topic(p_topic text, p_send boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text := split_part(p_topic, ':', 1);
  v_id   uuid := private.try_uuid(split_part(p_topic, ':', 2));
begin
  if v_id is null then
    return false;
  end if;
  case v_kind
    when 'conversation' then
      if p_send then
        return v_id in (select private.my_conversation_ids());
      end if;
      return v_id in (select private.my_readable_conversation_ids());
    when 'project' then
      return not p_send and v_id in (select private.my_project_ids());
    when 'progress' then
      return not p_send and v_id in (select private.my_project_ids());
    when 'user' then
      return not p_send and v_id = (select auth.uid());
    when 'org' then
      return v_id in (select private.my_org_ids());
    else
      return false;
  end case;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Organization logos. A public bucket, so the image loads and caches like
--    any other; only people who manage the organization can change it.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-logos', 'org-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "org-logos: managers read" on storage.objects;
create policy "org-logos: managers read" on storage.objects for select to authenticated
  using (bucket_id = 'org-logos'
         and private.try_uuid((storage.foldername(name))[1]) in (select private.orgs_with_permission('org.manage')));
drop policy if exists "org-logos: managers upload" on storage.objects;
create policy "org-logos: managers upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'org-logos'
              and private.try_uuid((storage.foldername(name))[1]) in (select private.orgs_with_permission('org.manage')));
drop policy if exists "org-logos: managers delete" on storage.objects;
create policy "org-logos: managers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'org-logos'
         and private.try_uuid((storage.foldername(name))[1]) in (select private.orgs_with_permission('org.manage')));

-- A logo can only point into the organization's own folder.
alter table public.organizations drop constraint if exists organizations_logo_path_own_folder;
alter table public.organizations add constraint organizations_logo_path_own_folder
  check (logo_path is null or logo_path like id::text || '/%');
