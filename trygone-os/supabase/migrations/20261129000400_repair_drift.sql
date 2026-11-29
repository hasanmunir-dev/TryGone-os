-- =============================================================================
-- TryGone OS — 20261129000400 Repair drift
--
-- `node scripts/check-schema.mjs` showed that some databases hold older
-- versions of items from 0100, 0400 and 1000 (those files changed after they
-- were applied). This restores the versions in the repository. Safe to run on
-- any database.
-- =============================================================================

-- From 20261112000100_foundation.sql
create or replace function private.is_trusted()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('trygone.trusted', true), '') = 'on'
      or coalesce((select auth.jwt() ->> 'role'), '') not in ('anon', 'authenticated');
$$;

-- From 20261112000400_projects_tasks_todos.sql
create or replace function private.log_assignee_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.task_assignees := coalesce(new, old);
begin
  insert into public.task_activity (task_id, project_id, organization_id, actor_id, action, changes)
  select v_row.task_id, v_row.project_id, v_row.organization_id, (select auth.uid()),
         case when tg_op = 'INSERT' then 'assigned' else 'unassigned' end,
         jsonb_build_object('user_id', v_row.user_id)
  where exists (select 1 from public.tasks where id = v_row.task_id);  -- skip during cascades
  return null;
end;
$$;

-- From 20261112001000_documents_storage.sql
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
drop trigger if exists document_versions_fill_scope on public.document_versions;
create trigger document_versions_fill_scope before insert on public.document_versions
  for each row execute function private.fill_document_scope();
drop trigger if exists document_permissions_fill_scope on public.document_permissions;
create trigger document_permissions_fill_scope before insert on public.document_permissions
  for each row execute function private.fill_document_scope();
