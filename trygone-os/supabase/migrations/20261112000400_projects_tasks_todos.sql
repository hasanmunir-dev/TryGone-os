-- =============================================================================
-- TryGone OS — 0400 Projects, tasks and todos
--
-- Access model
--   read   : project is org-visible, or you are a project/team member, or you
--            hold projects.view_all
--   write  : project lead/member, member of the project's team, or projects.manage_all
--   manage : project lead or projects.manage_all (settings, workflow, members)
-- Child tables carry project_id (composite FK to tasks) so every policy is a
-- cheap `project_id in (select …)` check.
-- =============================================================================

create type public.project_status        as enum ('planned', 'active', 'on_hold', 'completed', 'archived');
create type public.project_visibility    as enum ('organization', 'private');
create type public.project_role          as enum ('lead', 'member', 'viewer');
create type public.task_status_category  as enum ('backlog', 'unstarted', 'started', 'review', 'completed', 'cancelled');
create type public.task_type             as enum ('epic', 'story', 'task', 'bug', 'subtask');
create type public.task_priority         as enum ('none', 'low', 'medium', 'high', 'urgent');
create type public.task_dependency_type  as enum ('blocks', 'relates_to', 'duplicates');

-- -----------------------------------------------------------------------------
-- Projects
-- -----------------------------------------------------------------------------
create table public.projects (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  key               text not null check (key ~ '^[A-Z][A-Z0-9]{1,9}$'),
  name              text not null check (char_length(name) between 2 and 120),
  description       text,
  status            public.project_status not null default 'active',
  visibility        public.project_visibility not null default 'organization',
  team_id           uuid,
  lead_user_id      uuid,
  start_date        date,
  target_date       date,
  completed_at      timestamptz,
  next_task_number  integer not null default 1,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  unique (organization_id, key),
  unique (id, organization_id),
  foreign key (team_id, organization_id) references public.teams (id, organization_id) on delete set null (team_id),
  foreign key (organization_id, lead_user_id) references public.organization_memberships (organization_id, user_id) on delete set null (lead_user_id)
);
create index projects_org_idx on public.projects (organization_id) where deleted_at is null;
create index projects_team_idx on public.projects (team_id);

create table public.project_members (
  project_id       uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null,
  role             public.project_role not null default 'member',
  added_by         uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  primary key (project_id, user_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);
create index project_members_user_idx on public.project_members (user_id);

-- Configurable workflow: statuses per project, seeded on project creation.
create table public.task_statuses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  project_id       uuid not null,
  name             text not null check (char_length(name) between 1 and 40),
  category         public.task_status_category not null,
  color            text not null default '#9BAE91',
  position         integer not null default 0,
  is_default       boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (project_id, name),
  unique (id, project_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade
);
create unique index task_statuses_one_default on public.task_statuses (project_id) where is_default;

create table public.milestones (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  project_id       uuid not null,
  name             text not null check (char_length(name) between 1 and 120),
  description      text,
  due_date         date,
  completed_at     timestamptz,
  position         integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, project_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade
);
create index milestones_due_idx on public.milestones (due_date) where completed_at is null;

create table public.sprints (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  project_id       uuid not null,
  name             text not null check (char_length(name) between 1 and 80),
  goal             text,
  starts_on        date not null,
  ends_on          date not null,
  status           text not null default 'planned' check (status in ('planned', 'active', 'completed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (id, project_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade
);
create unique index sprints_one_active on public.sprints (project_id) where status = 'active';

create table public.labels (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 40),
  color            text not null default '#C47759',
  created_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create unique index labels_name_key on public.labels (organization_id, lower(name));

-- -----------------------------------------------------------------------------
-- Tasks (epics, stories, tasks, bugs and subtasks share one table;
-- hierarchy via parent_id)
-- -----------------------------------------------------------------------------
create table public.tasks (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null,
  project_id        uuid not null,
  number            integer not null,
  type              public.task_type not null default 'task',
  parent_id         uuid,
  status_id         uuid not null,
  priority          public.task_priority not null default 'none',
  title             text not null check (char_length(title) between 1 and 300),
  description       text,
  milestone_id      uuid,
  sprint_id         uuid,
  start_date        date,
  due_at            timestamptz,
  completed_at      timestamptz,
  estimate_points   numeric(6, 2),
  estimate_minutes  integer check (estimate_minutes >= 0),
  position          double precision not null default 0,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  search            tsvector generated always as (
                      to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, ''))
                    ) stored,
  unique (project_id, number),
  unique (id, project_id),
  unique (id, organization_id),
  check (parent_id is null or parent_id <> id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade,
  foreign key (status_id, project_id) references public.task_statuses (id, project_id),
  foreign key (parent_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (milestone_id, project_id) references public.milestones (id, project_id) on delete set null (milestone_id),
  foreign key (sprint_id, project_id) references public.sprints (id, project_id) on delete set null (sprint_id)
);
create index tasks_project_status_idx on public.tasks (project_id, status_id, position) where deleted_at is null;
create index tasks_parent_idx on public.tasks (parent_id) where parent_id is not null;
create index tasks_sprint_idx on public.tasks (sprint_id) where sprint_id is not null;
create index tasks_due_idx on public.tasks (due_at) where deleted_at is null and completed_at is null;
create index tasks_search_idx on public.tasks using gin (search);

create table public.task_assignees (
  task_id          uuid not null,
  project_id       uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null,
  assigned_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  primary key (task_id, user_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);
create index task_assignees_user_idx on public.task_assignees (user_id);

create table public.task_comments (
  id                 uuid primary key default gen_random_uuid(),
  task_id            uuid not null,
  project_id         uuid not null,
  organization_id    uuid not null,
  author_id          uuid not null references auth.users (id) on delete cascade,
  body               text not null check (char_length(body) between 1 and 20000),
  mentioned_user_ids uuid[] not null default '{}',
  edited_at          timestamptz,
  deleted_at         timestamptz,
  created_at         timestamptz not null default now(),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);

create table public.task_attachments (
  id               uuid primary key default gen_random_uuid(),
  task_id          uuid not null,
  project_id       uuid not null,
  organization_id  uuid not null,
  storage_path     text not null,   -- org-files/{org}/tasks/{task_id}/{file}
  file_name        text not null,
  mime_type        text,
  size_bytes       bigint check (size_bytes >= 0),
  uploaded_by      uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index task_attachments_task_idx on public.task_attachments (task_id);

create table public.task_labels (
  task_id          uuid not null,
  label_id         uuid not null,
  project_id       uuid not null,
  organization_id  uuid not null,
  primary key (task_id, label_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (label_id, organization_id) references public.labels (id, organization_id) on delete cascade
);
create index task_labels_label_idx on public.task_labels (label_id);

create table public.task_dependencies (
  task_id             uuid not null,
  depends_on_task_id  uuid not null,
  project_id          uuid not null,
  organization_id     uuid not null,
  type                public.task_dependency_type not null default 'blocks',
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  primary key (task_id, depends_on_task_id),
  check (task_id <> depends_on_task_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (depends_on_task_id, organization_id) references public.tasks (id, organization_id) on delete cascade
);
create index task_dependencies_reverse_idx on public.task_dependencies (depends_on_task_id);

create table public.task_activity (
  id               bigint generated always as identity primary key,
  task_id          uuid not null,
  project_id       uuid not null,
  organization_id  uuid not null,
  actor_id         uuid references auth.users (id) on delete set null,
  action           text not null,      -- created | updated | assigned | unassigned | commented | deleted
  changes          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index task_activity_task_idx on public.task_activity (task_id, created_at desc);

create table public.time_entries (
  id               uuid primary key default gen_random_uuid(),
  task_id          uuid not null,
  project_id       uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null references auth.users (id) on delete cascade,
  started_at       timestamptz not null,
  ended_at         timestamptz,
  minutes          integer generated always as (
                     case when ended_at is null then null
                          else greatest(0, (extract(epoch from (ended_at - started_at)) / 60)::integer) end
                   ) stored,
  note             text,
  created_at       timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade
);
create index time_entries_user_idx on public.time_entries (user_id, started_at desc);
create index time_entries_task_idx on public.time_entries (task_id);
create unique index time_entries_one_running on public.time_entries (user_id) where ended_at is null;

-- Intern / employee evaluation on a piece of work.
create table public.task_evaluations (
  id               uuid primary key default gen_random_uuid(),
  task_id          uuid not null,
  project_id       uuid not null,
  organization_id  uuid not null,
  evaluator_id     uuid not null references auth.users (id) on delete cascade,
  evaluatee_id     uuid not null,
  score            numeric(5, 2) check (score between 0 and 100),
  rubric           jsonb not null default '{}'::jsonb,
  feedback         text,
  is_shared        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (task_id, evaluator_id, evaluatee_id),
  foreign key (task_id, project_id) references public.tasks (id, project_id) on delete cascade,
  foreign key (organization_id, evaluatee_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);

-- -----------------------------------------------------------------------------
-- Personal todos (private to their owner)
-- -----------------------------------------------------------------------------
create table public.todo_lists (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  organization_id  uuid references public.organizations (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 80),
  position         double precision not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id)
);

create table public.todos (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  list_id          uuid,
  organization_id  uuid references public.organizations (id) on delete cascade,
  task_id          uuid references public.tasks (id) on delete set null,
  title            text not null check (char_length(title) between 1 and 300),
  notes            text,
  due_at           timestamptz,
  completed_at     timestamptz,
  position         double precision not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (list_id, user_id) references public.todo_lists (id, user_id) on delete cascade
);
create index todos_user_idx on public.todos (user_id, completed_at, position);

create table public.todo_reminders (
  id         uuid primary key default gen_random_uuid(),
  todo_id    uuid not null references public.todos (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  remind_at  timestamptz not null,
  sent_at    timestamptz,
  created_at timestamptz not null default now()
);
create index todo_reminders_due_idx on public.todo_reminders (remind_at) where sent_at is null;

-- Triggers: updated_at / organization lock
do $$
declare t text;
begin
  foreach t in array array['projects','milestones','sprints','tasks','task_evaluations'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$s for each row execute function private.set_updated_at()', t);
  end loop;
  foreach t in array array['todo_lists','todos'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$s for each row execute function private.set_updated_at()', t);
  end loop;
  foreach t in array array['projects','project_members','task_statuses','milestones','sprints','labels','tasks',
                           'task_assignees','task_comments','task_attachments','task_labels','task_dependencies',
                           'time_entries','task_evaluations'] loop
    execute format('create trigger %1$s_lock_org before update on public.%1$s for each row execute function private.lock_organization_id()', t);
  end loop;
end $$;

-- =============================================================================
-- Access helpers
-- =============================================================================
create or replace function private.my_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  where p.organization_id in (select private.my_org_ids())
    and (
      p.visibility = 'organization'
      or p.organization_id in (select private.orgs_with_permission('projects.view_all'))
      or p.team_id in (select private.my_team_ids())
      or exists (select 1 from public.project_members pm
                 where pm.project_id = p.id and pm.user_id = (select auth.uid()))
    );
$$;

create or replace function private.my_writable_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  where p.organization_id in (select private.my_org_ids())
    and (
      p.organization_id in (select private.orgs_with_permission('projects.manage_all'))
      or p.team_id in (select private.my_team_ids())
      or exists (select 1 from public.project_members pm
                 where pm.project_id = p.id and pm.user_id = (select auth.uid()) and pm.role in ('lead', 'member'))
    );
$$;

create or replace function private.my_managed_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  where p.organization_id in (select private.my_org_ids())
    and (
      p.organization_id in (select private.orgs_with_permission('projects.manage_all'))
      or p.lead_user_id = (select auth.uid())
      or exists (select 1 from public.project_members pm
                 where pm.project_id = p.id and pm.user_id = (select auth.uid()) and pm.role = 'lead')
    );
$$;

-- =============================================================================
-- Behaviour triggers
-- =============================================================================

-- New project: seed workflow, make creator the lead.
create or replace function private.on_project_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.task_statuses (organization_id, project_id, name, category, color, position, is_default) values
    (new.organization_id, new.id, 'Backlog',     'backlog',   '#9BAE91', 0, false),
    (new.organization_id, new.id, 'To do',       'unstarted', '#74796F', 1, true),
    (new.organization_id, new.id, 'In progress', 'started',   '#C47759', 2, false),
    (new.organization_id, new.id, 'In review',   'review',    '#9E5539', 3, false),
    (new.organization_id, new.id, 'Done',        'completed', '#315B45', 4, false),
    (new.organization_id, new.id, 'Cancelled',   'cancelled', '#5F645A', 5, false);

  if new.created_by is not null then
    insert into public.project_members (project_id, organization_id, user_id, role, added_by)
    select new.id, new.organization_id, new.created_by, 'lead', new.created_by
    where exists (select 1 from public.organization_memberships
                  where organization_id = new.organization_id and user_id = new.created_by)
    on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger projects_after_insert after insert on public.projects
  for each row execute function private.on_project_created();

create or replace function private.before_project_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.key := upper(new.key);
  new.created_by := coalesce(new.created_by, (select auth.uid()));
  new.next_task_number := 1;
  return new;
end;
$$;
create trigger projects_before_insert before insert on public.projects
  for each row execute function private.before_project_insert();

-- New task: per-project number, default status, completion timestamp.
create or replace function private.before_task_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category public.task_status_category;
begin
  if tg_op = 'INSERT' then
    update public.projects
       set next_task_number = next_task_number + 1
     where id = new.project_id
    returning next_task_number - 1 into new.number;

    if new.status_id is null then
      select id into new.status_id from public.task_statuses
       where project_id = new.project_id
       order by is_default desc, position
       limit 1;
    end if;
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  else
    if new.number is distinct from old.number or new.project_id is distinct from old.project_id then
      raise exception 'Task number and project cannot be changed' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' or new.status_id is distinct from old.status_id then
    select category into v_category from public.task_statuses where id = new.status_id;
    if v_category = 'completed' then
      new.completed_at := coalesce(new.completed_at, now());
    else
      new.completed_at := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger tasks_before_write before insert or update on public.tasks
  for each row execute function private.before_task_write();

-- Activity log
create or replace function private.log_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes jsonb := '{}'::jsonb;
  v_col     text;
  v_old     jsonb;
  v_new     jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.task_activity (task_id, project_id, organization_id, actor_id, action)
    values (new.id, new.project_id, new.organization_id, (select auth.uid()), 'created');
    return null;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  foreach v_col in array array['title','status_id','priority','type','parent_id','milestone_id','sprint_id',
                               'start_date','due_at','estimate_points','deleted_at'] loop
    if v_old -> v_col is distinct from v_new -> v_col then
      v_changes := v_changes || jsonb_build_object(v_col, jsonb_build_object('from', v_old -> v_col, 'to', v_new -> v_col));
    end if;
  end loop;
  if old.description is distinct from new.description then
    v_changes := v_changes || '{"description": {"changed": true}}'::jsonb;
  end if;

  if v_changes <> '{}'::jsonb then
    insert into public.task_activity (task_id, project_id, organization_id, actor_id, action, changes)
    values (new.id, new.project_id, new.organization_id, (select auth.uid()),
            case when new.deleted_at is not null and old.deleted_at is null then 'deleted' else 'updated' end,
            v_changes);
  end if;
  return null;
end;
$$;
create trigger tasks_activity after insert or update on public.tasks
  for each row execute function private.log_task_activity();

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
create trigger task_assignees_activity after insert or delete on public.task_assignees
  for each row execute function private.log_assignee_activity();

-- Comments: stamp author, validate mentions are org members.
create or replace function private.before_task_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := (select auth.uid());
  elsif new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  select coalesce(array_agg(distinct u), '{}') into new.mentioned_user_ids
    from unnest(new.mentioned_user_ids) u
   where exists (select 1 from public.organization_memberships m
                 where m.organization_id = new.organization_id and m.user_id = u and m.status = 'active');
  return new;
end;
$$;
create trigger task_comments_before before insert or update on public.task_comments
  for each row execute function private.before_task_comment();

-- Child rows inherit organization/project from the parent task so clients
-- only send task_id. Also blocks forging organization_id.
create or replace function private.fill_task_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select t.project_id, t.organization_id into new.project_id, new.organization_id
    from public.tasks t where t.id = new.task_id;
  if new.project_id is null then
    raise exception 'Task not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['task_assignees','task_comments','task_attachments','task_labels',
                           'task_dependencies','time_entries','task_evaluations'] loop
    execute format('create trigger %1$s_fill_scope before insert on public.%1$s for each row execute function private.fill_task_scope()', t);
  end loop;
end $$;

-- Same for project-scoped tables.
create or replace function private.fill_project_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select p.organization_id into new.organization_id from public.projects p where p.id = new.project_id;
  if new.organization_id is null then
    raise exception 'Project not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['project_members','task_statuses','milestones','sprints','tasks'] loop
    execute format('create trigger %1$s_fill_scope before insert on public.%1$s for each row execute function private.fill_project_scope()', t);
  end loop;
end $$;

-- =============================================================================
-- RLS
-- =============================================================================
alter table public.projects          enable row level security;
alter table public.project_members   enable row level security;
alter table public.task_statuses     enable row level security;
alter table public.milestones        enable row level security;
alter table public.sprints           enable row level security;
alter table public.labels            enable row level security;
alter table public.tasks             enable row level security;
alter table public.task_assignees    enable row level security;
alter table public.task_comments     enable row level security;
alter table public.task_attachments  enable row level security;
alter table public.task_labels       enable row level security;
alter table public.task_dependencies enable row level security;
alter table public.task_activity     enable row level security;
alter table public.time_entries      enable row level security;
alter table public.task_evaluations  enable row level security;
alter table public.todo_lists        enable row level security;
alter table public.todos             enable row level security;
alter table public.todo_reminders    enable row level security;

-- projects
create policy "projects: read visible" on public.projects for select to authenticated
  using (
    id in (select private.my_project_ids())
    -- lets insert(...).select() return a just-created private project
    or (created_by = (select auth.uid()) and organization_id in (select private.my_org_ids()))
  );
create policy "projects: create with projects.create" on public.projects for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('projects.create')));
create policy "projects: managers update" on public.projects for update to authenticated
  using (id in (select private.my_managed_project_ids()))
  with check (id in (select private.my_managed_project_ids()));
create policy "projects: manage_all deletes" on public.projects for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('projects.manage_all')));

-- project-scoped config: read if visible, write if managed
do $$
declare t text;
begin
  foreach t in array array['project_members','task_statuses','milestones','sprints'] loop
    execute format($f$
      create policy "%1$s: read" on public.%1$s for select to authenticated
        using (project_id in (select private.my_project_ids()));
      create policy "%1$s: managers write" on public.%1$s for all to authenticated
        using (project_id in (select private.my_managed_project_ids()))
        with check (project_id in (select private.my_managed_project_ids()));
    $f$, t);
  end loop;
end $$;

-- labels
create policy "labels: members read" on public.labels for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "labels: members create" on public.labels for insert to authenticated
  with check (organization_id in (select private.my_org_ids()));
create policy "labels: manage_all edits" on public.labels for update to authenticated
  using (organization_id in (select private.orgs_with_permission('projects.manage_all')))
  with check (organization_id in (select private.orgs_with_permission('projects.manage_all')));
create policy "labels: manage_all deletes" on public.labels for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('projects.manage_all')));

-- tasks
create policy "tasks: read visible" on public.tasks for select to authenticated
  using (project_id in (select private.my_project_ids()));
create policy "tasks: writers insert" on public.tasks for insert to authenticated
  with check (project_id in (select private.my_writable_project_ids()));
create policy "tasks: writers update" on public.tasks for update to authenticated
  using (project_id in (select private.my_writable_project_ids()))
  with check (project_id in (select private.my_writable_project_ids()));
create policy "tasks: managers delete" on public.tasks for delete to authenticated
  using (project_id in (select private.my_managed_project_ids()));

-- task children written by project writers
do $$
declare t text;
begin
  foreach t in array array['task_assignees','task_labels','task_dependencies'] loop
    execute format($f$
      create policy "%1$s: read" on public.%1$s for select to authenticated
        using (project_id in (select private.my_project_ids()));
      create policy "%1$s: writers insert" on public.%1$s for insert to authenticated
        with check (project_id in (select private.my_writable_project_ids()));
      create policy "%1$s: writers delete" on public.%1$s for delete to authenticated
        using (project_id in (select private.my_writable_project_ids()));
    $f$, t);
  end loop;
end $$;

-- comments and attachments: anyone who can see the task may add; authors edit their own
create policy "task_comments: read" on public.task_comments for select to authenticated
  using (project_id in (select private.my_project_ids()));
create policy "task_comments: viewers comment" on public.task_comments for insert to authenticated
  with check (project_id in (select private.my_project_ids()));
create policy "task_comments: authors edit" on public.task_comments for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "task_comments: authors or managers delete" on public.task_comments for delete to authenticated
  using (author_id = (select auth.uid()) or project_id in (select private.my_managed_project_ids()));

create policy "task_attachments: read" on public.task_attachments for select to authenticated
  using (project_id in (select private.my_project_ids()));
create policy "task_attachments: viewers upload" on public.task_attachments for insert to authenticated
  with check (project_id in (select private.my_project_ids()) and uploaded_by = (select auth.uid()));
create policy "task_attachments: uploader or managers delete" on public.task_attachments for delete to authenticated
  using (uploaded_by = (select auth.uid()) or project_id in (select private.my_managed_project_ids()));

create policy "task_activity: read" on public.task_activity for select to authenticated
  using (project_id in (select private.my_project_ids()));

create policy "time_entries: read" on public.time_entries for select to authenticated
  using (project_id in (select private.my_project_ids()));
create policy "time_entries: own write" on public.time_entries for insert to authenticated
  with check (user_id = (select auth.uid()) and project_id in (select private.my_writable_project_ids()));
create policy "time_entries: own update" on public.time_entries for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "time_entries: own delete" on public.time_entries for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "task_evaluations: read own, given, or managed" on public.task_evaluations for select to authenticated
  using (
    (evaluatee_id = (select auth.uid()) and is_shared)
    or evaluator_id = (select auth.uid())
    or project_id in (select private.my_managed_project_ids())
  );
create policy "task_evaluations: managers and evaluators write" on public.task_evaluations for insert to authenticated
  with check (
    evaluator_id = (select auth.uid())
    and project_id in (select private.my_project_ids())
    and (project_id in (select private.my_managed_project_ids())
         or organization_id in (select private.orgs_with_permission('academy.evaluate')))
  );
create policy "task_evaluations: evaluator edits" on public.task_evaluations for update to authenticated
  using (evaluator_id = (select auth.uid())) with check (evaluator_id = (select auth.uid()));

-- todos: strictly personal
create policy "todo_lists: owner" on public.todo_lists for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "todos: owner" on public.todos for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "todo_reminders: owner" on public.todo_reminders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
