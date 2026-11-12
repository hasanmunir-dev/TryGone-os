-- =============================================================================
-- TryGone OS — 1000 Documents and Storage
--
-- Buckets
--   avatars       public read; users write {user_id}/*
--   org-files     private; path = {organization_id}/{scope}/{scope_id}/{file}
--   certificates  private; path = {organization_id}/{certificate_id}.pdf
--   exports       private; written by the heavy backend; {organization_id}/{job_id}/{file}
--
-- org-files scopes and who may read / write:
--   documents/{document_id}       document access (see can_access_document)
--   tasks/{task_id}               project viewers read, viewers upload
--   conversations/{conv_id}       conversation readers read, members upload
--   applications/{application_id} applications.review (uploads via server)
--   finance/expenses/{expense_id} expense readers; submitter uploads
--   hr/{user_id}                  hr.view, or the user themselves (read)
--   org/…                         org branding: members read, org.manage write
-- =============================================================================

create type public.document_access as enum ('view', 'comment', 'edit');

create table public.documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  folder_path      text not null default '/',
  title            text not null check (char_length(title) between 1 and 200),
  description      text,
  kind             text not null default 'file' check (kind in ('file', 'page', 'link', 'policy', 'contract', 'certificate')),
  visibility       text not null default 'restricted' check (visibility in ('organization', 'restricted')),
  owner_id         uuid default auth.uid() references auth.users (id) on delete set null,
  current_version  integer not null default 0,
  content          text,                  -- for kind = 'page'
  url              text,                  -- for kind = 'link'
  requires_approval boolean not null default false,
  approved_by      uuid references auth.users (id) on delete set null,
  approved_at      timestamptz,
  expires_at       timestamptz,
  project_id       uuid,
  team_id          uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  unique (id, organization_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete set null (project_id),
  foreign key (team_id, organization_id) references public.teams (id, organization_id) on delete set null (team_id)
);
create index documents_org_idx on public.documents (organization_id, folder_path) where deleted_at is null;
create index documents_expiry_idx on public.documents (expires_at) where expires_at is not null and deleted_at is null;
create index documents_title_trgm on public.documents using gin (title extensions.gin_trgm_ops);

create table public.document_versions (
  id               uuid primary key default gen_random_uuid(),
  document_id      uuid not null,
  organization_id  uuid not null,
  version          integer not null,
  storage_path     text,                -- org-files/{org}/documents/{document_id}/v{n}-{file}
  file_name        text,
  mime_type        text,
  size_bytes       bigint,
  checksum         text,
  change_note      text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (document_id, version),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade
);

create table public.document_permissions (
  id               uuid primary key default gen_random_uuid(),
  document_id      uuid not null,
  organization_id  uuid not null,
  user_id          uuid,
  team_id          uuid,
  access           public.document_access not null default 'view',
  granted_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  check ((user_id is null) <> (team_id is null)),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (team_id, organization_id) references public.teams (id, organization_id) on delete cascade
);
create unique index document_permissions_user_key on public.document_permissions (document_id, user_id) where user_id is not null;
create unique index document_permissions_team_key on public.document_permissions (document_id, team_id) where team_id is not null;

create trigger documents_updated_at before update on public.documents
  for each row execute function private.set_updated_at();
do $$
declare t text;
begin
  foreach t in array array['documents','document_versions','document_permissions'] loop
    execute format('create trigger %1$s_lock_org before update on public.%1$s for each row execute function private.lock_organization_id()', t);
  end loop;
end $$;

-- Children inherit organization_id from their document.
create or replace function private.fill_document_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select d.organization_id into new.organization_id from public.documents d where d.id = new.document_id;
  if new.organization_id is null then
    raise exception 'Document not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger document_versions_fill_scope before insert on public.document_versions
  for each row execute function private.fill_document_scope();
create trigger document_permissions_fill_scope before insert on public.document_permissions
  for each row execute function private.fill_document_scope();

-- -----------------------------------------------------------------------------
-- Access helpers
-- -----------------------------------------------------------------------------
create or replace function private.document_access_level(p_document uuid)
returns int   -- 0 none, 1 view, 2 comment, 3 edit, 4 owner/manage
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(level), 0) from (
    select 4 as level from public.documents d
     where d.id = p_document
       and d.organization_id in (select private.my_org_ids())
       and (d.owner_id = (select auth.uid())
            or d.organization_id in (select private.orgs_with_permission('documents.manage')))
    union all
    select 1 from public.documents d
     where d.id = p_document and d.visibility = 'organization'
       and d.organization_id in (select private.my_org_ids())
    union all
    select case dp.access when 'view' then 1 when 'comment' then 2 else 3 end
      from public.document_permissions dp
     where dp.document_id = p_document
       and dp.organization_id in (select private.my_org_ids())
       and (dp.user_id = (select auth.uid()) or dp.team_id in (select private.my_team_ids()))
  ) levels;
$$;

create or replace function private.my_document_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id from public.documents d
  where d.organization_id in (select private.my_org_ids())
    and (d.visibility = 'organization'
         or d.owner_id = (select auth.uid())
         or d.organization_id in (select private.orgs_with_permission('documents.manage'))
         or exists (select 1 from public.document_permissions dp
                    where dp.document_id = d.id
                      and (dp.user_id = (select auth.uid()) or dp.team_id in (select private.my_team_ids()))));
$$;

-- Bump current_version when a version is added.
create or replace function private.after_document_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.documents set current_version = greatest(current_version, new.version) where id = new.document_id;
  return null;
end;
$$;
create trigger document_versions_after_insert after insert on public.document_versions
  for each row execute function private.after_document_version();

create or replace function private.notify_document_shared()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc  public.documents;
  v_slug text;
  v_user uuid;
begin
  select * into v_doc from public.documents where id = new.document_id;
  select slug into v_slug from public.organizations where id = new.organization_id;
  for v_user in
    select new.user_id where new.user_id is not null
    union
    select tm.user_id from public.team_members tm where tm.team_id = new.team_id
  loop
    perform private.notify(v_user, new.organization_id, 'documents', 'document.shared',
      'A document was shared with you: ' || v_doc.title, null,
      '/o/' || v_slug || '/documents/' || v_doc.id,
      jsonb_build_object('document_id', v_doc.id, 'title', v_doc.title, 'access', new.access),
      'DOCUMENT_SHARED', 'document.shared:' || new.id || ':' || v_user);
  end loop;
  return null;
end;
$$;
create trigger document_permissions_notify after insert on public.document_permissions
  for each row execute function private.notify_document_shared();

-- -----------------------------------------------------------------------------
-- RLS: documents
-- -----------------------------------------------------------------------------
alter table public.documents            enable row level security;
alter table public.document_versions    enable row level security;
alter table public.document_permissions enable row level security;

create policy "documents: read accessible" on public.documents for select to authenticated
  using (id in (select private.my_document_ids())
         or (owner_id = (select auth.uid()) and organization_id in (select private.my_org_ids())));
create policy "documents: members create" on public.documents for insert to authenticated
  with check (organization_id in (select private.my_org_ids()) and owner_id = (select auth.uid()));
create policy "documents: editors update" on public.documents for update to authenticated
  using (private.document_access_level(id) >= 3)
  with check (organization_id in (select private.my_org_ids()));
create policy "documents: owners delete" on public.documents for delete to authenticated
  using (private.document_access_level(id) >= 4);

create policy "document_versions: read" on public.document_versions for select to authenticated
  using (document_id in (select private.my_document_ids()));
create policy "document_versions: editors add" on public.document_versions for insert to authenticated
  with check (private.document_access_level(document_id) >= 3);

create policy "document_permissions: read" on public.document_permissions for select to authenticated
  using (document_id in (select private.my_document_ids()));
create policy "document_permissions: owners share" on public.document_permissions for all to authenticated
  using (private.document_access_level(document_id) >= 4)
  with check (private.document_access_level(document_id) >= 4);

-- =============================================================================
-- Storage
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars',      'avatars',      true,  2097152,  array['image/png', 'image/jpeg', 'image/webp']),
  ('org-files',    'org-files',    false, 52428800, null),
  ('certificates', 'certificates', false, 10485760, array['application/pdf']),
  ('exports',      'exports',      false, 524288000, null)
on conflict (id) do nothing;

-- Safe uuid parse (bad paths must deny, not error).
create or replace function private.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

-- One function decides access for every object in org-files.
create or replace function private.can_access_org_file(p_name text, p_write boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts  text[] := string_to_array(p_name, '/');
  v_org    uuid   := private.try_uuid(v_parts[1]);
  v_scope  text   := v_parts[2];
  v_id     uuid   := private.try_uuid(v_parts[3]);
begin
  if v_org is null or not private.is_org_member(v_org) then
    return false;
  end if;

  case v_scope
    when 'documents' then
      return (select organization_id from public.documents where id = v_id) = v_org
         and private.document_access_level(v_id) >= case when p_write then 3 else 1 end;
    when 'tasks' then
      return exists (select 1 from public.tasks t where t.id = v_id and t.organization_id = v_org
                     and t.project_id in (select private.my_project_ids()));
    when 'conversations' then
      if not exists (select 1 from public.conversations c where c.id = v_id and c.organization_id = v_org) then
        return false;
      end if;
      if p_write then
        return v_id in (select private.my_conversation_ids());
      end if;
      return v_id in (select private.my_readable_conversation_ids());
    when 'applications' then
      return not p_write and private.has_permission(v_org, 'applications.review');
    when 'finance' then
      v_id := private.try_uuid(v_parts[4]);   -- finance/expenses/{expense_id}/file
      return v_parts[3] = 'expenses' and exists (
        select 1 from public.expenses e where e.id = v_id and e.organization_id = v_org
          and (e.submitted_by = (select auth.uid())
               or (not p_write and (private.has_permission(v_org, 'finance.view')
                                    or private.has_permission(v_org, 'expenses.approve')))));
    when 'hr' then
      return private.has_permission(v_org, case when p_write then 'hr.manage' else 'hr.view' end)
          or (not p_write and v_id = (select auth.uid()));
    when 'org' then
      return not p_write or private.has_permission(v_org, 'org.manage');
    else
      return false;
  end case;
end;
$$;

create policy "avatars: public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');
create policy "avatars: own folder write" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: own folder update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: own folder delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "org-files: read" on storage.objects for select to authenticated
  using (bucket_id = 'org-files' and private.can_access_org_file(name, false));
create policy "org-files: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'org-files' and private.can_access_org_file(name, true));
create policy "org-files: update" on storage.objects for update to authenticated
  using (bucket_id = 'org-files' and private.can_access_org_file(name, true));
create policy "org-files: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'org-files' and private.can_access_org_file(name, true));

create policy "certificates: holder or academy read" on storage.objects for select to authenticated
  using (bucket_id = 'certificates' and exists (
    select 1 from public.certificates c
     where c.organization_id = private.try_uuid((storage.foldername(name))[1])
       and name = c.organization_id || '/' || c.id || '.pdf'
       and (c.user_id = (select auth.uid())
            or private.has_permission(c.organization_id, 'certificates.issue')
            or private.has_permission(c.organization_id, 'academy.view_all'))));

-- exports: written by the heavy backend (service role); requester reads their job's files.
-- (policy added in 1100 once the jobs table exists)
