-- =============================================================================
-- TryGone OS — 0500 Communication
--
-- One `conversations` table covers direct messages, group conversations and
-- channels (public or private). Threads are messages with parent_id.
-- Read receipts are a per-member cursor (conversation_members.last_read_*),
-- which scales far better than one row per message per reader.
--
-- Access
--   read  : conversation member, or any org member for a public channel
--   post  : conversation member
--   moderate : conversation owner/admin, or channels.manage
-- =============================================================================

create type public.conversation_kind as enum ('direct', 'group', 'channel');
create type public.conversation_role as enum ('owner', 'admin', 'member');
create type public.notify_level      as enum ('all', 'mentions', 'none');

create table public.conversations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  kind             public.conversation_kind not null,
  name             text check (char_length(name) between 1 and 80),
  slug             text check (slug ~ '^[a-z0-9][a-z0-9_-]{0,79}$'),
  topic            text check (char_length(topic) <= 250),
  description      text check (char_length(description) <= 1000),
  is_private       boolean not null default true,
  team_id          uuid,
  project_id       uuid,
  direct_key       text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  last_message_at  timestamptz,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  check (kind <> 'channel' or (name is not null and slug is not null)),
  check (kind = 'channel' or is_private),
  check ((kind = 'direct') = (direct_key is not null)),
  foreign key (team_id, organization_id) references public.teams (id, organization_id) on delete set null (team_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete set null (project_id)
);
create unique index conversations_channel_slug_key on public.conversations (organization_id, slug) where kind = 'channel';
create unique index conversations_direct_key on public.conversations (organization_id, direct_key) where kind = 'direct';
create index conversations_public_idx on public.conversations (organization_id) where kind = 'channel' and not is_private;

create table public.conversation_members (
  conversation_id       uuid not null,
  organization_id       uuid not null,
  user_id               uuid not null,
  role                  public.conversation_role not null default 'member',
  notify                public.notify_level not null default 'all',
  last_read_at          timestamptz,
  last_read_message_id  uuid,
  muted_until           timestamptz,
  joined_at             timestamptz not null default now(),
  primary key (conversation_id, user_id),
  foreign key (conversation_id, organization_id) references public.conversations (id, organization_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.messages (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  conversation_id    uuid not null,
  author_id          uuid default auth.uid() references auth.users (id) on delete set null,
  parent_id          uuid,
  body               text not null check (char_length(body) between 1 and 20000),
  mentioned_user_ids uuid[] not null default '{}',
  is_system          boolean not null default false,
  reply_count        integer not null default 0,
  last_reply_at      timestamptz,
  pinned_at          timestamptz,
  pinned_by          uuid references auth.users (id) on delete set null,
  edited_at          timestamptz,
  deleted_at         timestamptz,
  created_at         timestamptz not null default now(),
  search             tsvector generated always as (to_tsvector('simple', body)) stored,
  unique (id, conversation_id),
  foreign key (conversation_id, organization_id) references public.conversations (id, organization_id) on delete cascade,
  foreign key (parent_id, conversation_id) references public.messages (id, conversation_id) on delete cascade
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc) where parent_id is null;
create index messages_thread_idx on public.messages (parent_id, created_at) where parent_id is not null;
create index messages_pinned_idx on public.messages (conversation_id) where pinned_at is not null;
create index messages_search_idx on public.messages using gin (search);

create table public.message_reactions (
  message_id       uuid not null,
  conversation_id  uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  emoji            text not null check (char_length(emoji) between 1 and 32),
  created_at       timestamptz not null default now(),
  primary key (message_id, user_id, emoji),
  foreign key (message_id, conversation_id) references public.messages (id, conversation_id) on delete cascade
);

create table public.message_attachments (
  id               uuid primary key default gen_random_uuid(),
  message_id       uuid not null,
  conversation_id  uuid not null,
  organization_id  uuid not null,
  storage_path     text not null,   -- org-files/{org}/conversations/{conversation_id}/{file}
  file_name        text not null,
  mime_type        text,
  size_bytes       bigint check (size_bytes >= 0),
  uploaded_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (message_id, conversation_id) references public.messages (id, conversation_id) on delete cascade
);
create index message_attachments_message_idx on public.message_attachments (message_id);

create trigger conversations_updated_at before update on public.conversations
  for each row execute function private.set_updated_at();
do $$
declare t text;
begin
  foreach t in array array['conversations','conversation_members','messages','message_reactions','message_attachments'] loop
    execute format('create trigger %1$s_lock_org before update on public.%1$s for each row execute function private.lock_organization_id()', t);
  end loop;
end $$;

-- =============================================================================
-- Helpers
-- =============================================================================
create or replace function private.my_conversation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.conversation_id
  from public.conversation_members cm
  where cm.user_id = (select auth.uid())
    and cm.organization_id in (select private.my_org_ids());
$$;

create or replace function private.my_readable_conversation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_conversation_ids()
  union
  select c.id from public.conversations c
  where c.kind = 'channel' and not c.is_private
    and c.organization_id in (select private.my_org_ids());
$$;

create or replace function private.my_moderated_conversation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.conversation_id
  from public.conversation_members cm
  where cm.user_id = (select auth.uid()) and cm.role in ('owner', 'admin')
    and cm.organization_id in (select private.my_org_ids())
  union
  select c.id from public.conversations c
  where c.kind = 'channel'
    and c.organization_id in (select private.orgs_with_permission('channels.manage'));
$$;

-- =============================================================================
-- Triggers
-- =============================================================================
create or replace function private.after_conversation_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null and new.kind <> 'direct' then
    insert into public.conversation_members (conversation_id, organization_id, user_id, role)
    values (new.id, new.organization_id, new.created_by, 'owner')
    on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger conversations_after_insert after insert on public.conversations
  for each row execute function private.after_conversation_created();

-- Members may update their own read cursor / notification settings, but only
-- moderators change roles.
create or replace function private.guard_conversation_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    select organization_id into new.organization_id from public.conversations where id = new.conversation_id;
    if new.user_id = (select auth.uid())
       and new.conversation_id not in (select private.my_moderated_conversation_ids()) then
      new.role := 'member';  -- self-join never grants elevated roles
    end if;
    return new;
  end if;
  if new.role is distinct from old.role
     and old.conversation_id not in (select private.my_moderated_conversation_ids()) then
    raise exception 'Only moderators can change roles' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id or new.conversation_id is distinct from old.conversation_id then
    raise exception 'Membership identity cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger conversation_members_guard before insert or update on public.conversation_members
  for each row execute function private.guard_conversation_member();

create or replace function private.before_message_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_mod  boolean;
  v_can_pin boolean;
begin
  if tg_op = 'INSERT' then
    select organization_id into new.organization_id from public.conversations where id = new.conversation_id;
    if not private.is_trusted() then
      new.author_id := (select auth.uid());
      new.is_system := false;
      new.pinned_at := null;
      new.pinned_by := null;
      new.reply_count := 0;
    end if;
    if new.parent_id is not null and exists (select 1 from public.messages where id = new.parent_id and parent_id is not null) then
      raise exception 'Replies cannot be nested' using errcode = '22023';
    end if;
  else
    if not private.is_trusted() then
      v_is_mod := old.conversation_id in (select private.my_moderated_conversation_ids());
      -- Pinning: moderators anywhere; any member in direct/group conversations.
      v_can_pin := v_is_mod or exists (
        select 1 from public.conversations c
        join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id = (select auth.uid())
        where c.id = old.conversation_id and c.kind <> 'channel');
      if new.pinned_at is distinct from old.pinned_at and not v_can_pin then
        raise exception 'You cannot pin messages here' using errcode = '42501';
      end if;
      if old.author_id is distinct from (select auth.uid()) then
        if new.body is distinct from old.body or new.mentioned_user_ids is distinct from old.mentioned_user_ids then
          raise exception 'You can only edit your own messages' using errcode = '42501';
        end if;
        if new.deleted_at is distinct from old.deleted_at and not v_is_mod then
          raise exception 'You can only delete your own messages' using errcode = '42501';
        end if;
      end if;
      if new.author_id is distinct from old.author_id or new.parent_id is distinct from old.parent_id
         or new.conversation_id is distinct from old.conversation_id or new.is_system is distinct from old.is_system
         or new.reply_count is distinct from old.reply_count then
        raise exception 'Protected message fields cannot be changed' using errcode = '42501';
      end if;
    end if;
    if new.body is distinct from old.body then
      new.edited_at := now();
    end if;
    if new.pinned_at is not null and old.pinned_at is null then
      new.pinned_by := (select auth.uid());
    end if;
  end if;

  -- Keep only mentions of people who can read this conversation.
  select coalesce(array_agg(distinct u), '{}') into new.mentioned_user_ids
    from unnest(new.mentioned_user_ids) u
   where exists (select 1 from public.conversation_members cm where cm.conversation_id = new.conversation_id and cm.user_id = u)
      or exists (select 1 from public.conversations c
                 join public.organization_memberships m on m.organization_id = c.organization_id and m.user_id = u and m.status = 'active'
                 where c.id = new.conversation_id and c.kind = 'channel' and not c.is_private);
  return new;
end;
$$;
create trigger messages_before_write before insert or update on public.messages
  for each row execute function private.before_message_write();

create or replace function private.after_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is null then
    update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  else
    update public.messages set reply_count = reply_count + 1, last_reply_at = new.created_at where id = new.parent_id;
  end if;
  -- The author has read their own message.
  update public.conversation_members
     set last_read_at = new.created_at, last_read_message_id = new.id
   where conversation_id = new.conversation_id and user_id = new.author_id and new.parent_id is null;
  return null;
end;
$$;
create trigger messages_after_insert after insert on public.messages
  for each row execute function private.after_message_insert();

create or replace function private.fill_message_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select m.conversation_id, m.organization_id into new.conversation_id, new.organization_id
    from public.messages m where m.id = new.message_id;
  if new.conversation_id is null then
    raise exception 'Message not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger message_reactions_fill_scope before insert on public.message_reactions
  for each row execute function private.fill_message_scope();
create trigger message_attachments_fill_scope before insert on public.message_attachments
  for each row execute function private.fill_message_scope();

-- =============================================================================
-- RPCs
-- =============================================================================
create or replace function public.get_or_create_direct_conversation(p_organization_id uuid, p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me  uuid := (select auth.uid());
  v_key text;
  v_id  uuid;
begin
  if v_me is null or not private.is_org_member(p_organization_id) then
    raise exception 'Not a member of this organization' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organization_memberships
                 where organization_id = p_organization_id and user_id = p_other_user_id and status = 'active') then
    raise exception 'That person is not an active member' using errcode = '42501';
  end if;

  v_key := least(v_me::text, p_other_user_id::text) || ':' || greatest(v_me::text, p_other_user_id::text);

  select id into v_id from public.conversations
   where organization_id = p_organization_id and kind = 'direct' and direct_key = v_key;
  if v_id is not null then
    return v_id;
  end if;

  perform private.set_trusted(true);
  insert into public.conversations (organization_id, kind, direct_key, created_by)
  values (p_organization_id, 'direct', v_key, v_me)
  on conflict (organization_id, direct_key) where kind = 'direct' do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.conversations
     where organization_id = p_organization_id and kind = 'direct' and direct_key = v_key;
  end if;
  insert into public.conversation_members (conversation_id, organization_id, user_id, role)
  select v_id, p_organization_id, u, 'member' from unnest(array[v_me, p_other_user_id]) as u
  on conflict do nothing;
  perform private.set_trusted(false);
  return v_id;
end;
$$;
revoke execute on function public.get_or_create_direct_conversation(uuid, uuid) from public, anon;
grant execute on function public.get_or_create_direct_conversation(uuid, uuid) to authenticated;

-- Unread counts for the sidebar in one round trip.
create or replace function public.my_unread_counts(p_organization_id uuid)
returns table (conversation_id uuid, unread integer, mentions integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select cm.conversation_id,
         count(m.id)::integer,
         count(m.id) filter (where (select auth.uid()) = any (m.mentioned_user_ids))::integer
    from public.conversation_members cm
    left join public.messages m
      on m.conversation_id = cm.conversation_id
     and m.parent_id is null
     and m.deleted_at is null
     and m.author_id is distinct from cm.user_id
     and m.created_at > coalesce(cm.last_read_at, '-infinity'::timestamptz)
   where cm.user_id = (select auth.uid()) and cm.organization_id = p_organization_id
   group by cm.conversation_id;
$$;
revoke execute on function public.my_unread_counts(uuid) from public, anon;
grant execute on function public.my_unread_counts(uuid) to authenticated;

-- =============================================================================
-- RLS
-- =============================================================================
alter table public.conversations        enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages             enable row level security;
alter table public.message_reactions    enable row level security;
alter table public.message_attachments  enable row level security;

create policy "conversations: read" on public.conversations for select to authenticated
  using (
    id in (select private.my_readable_conversation_ids())
    or (created_by = (select auth.uid()) and organization_id in (select private.my_org_ids()))
  );
create policy "conversations: create groups and channels" on public.conversations for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and organization_id in (select private.my_org_ids())
    and kind <> 'direct'
    and (kind <> 'channel' or organization_id in (select private.orgs_with_permission('channels.create')))
  );
create policy "conversations: moderators update" on public.conversations for update to authenticated
  using (id in (select private.my_moderated_conversation_ids()))
  with check (id in (select private.my_moderated_conversation_ids()));

create policy "conversation_members: read" on public.conversation_members for select to authenticated
  using (conversation_id in (select private.my_readable_conversation_ids()));
create policy "conversation_members: join public channels or add as moderator" on public.conversation_members for insert to authenticated
  with check (
    conversation_id in (select private.my_moderated_conversation_ids())
    or (conversation_id in (select c.id from public.conversations c where c.kind = 'group')
        and conversation_id in (select private.my_conversation_ids()))
    or (user_id = (select auth.uid())
        and conversation_id in (select c.id from public.conversations c
                                where c.kind = 'channel' and not c.is_private
                                  and c.organization_id in (select private.my_org_ids())))
  );
create policy "conversation_members: update own or moderate" on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid()) or conversation_id in (select private.my_moderated_conversation_ids()))
  with check (user_id = (select auth.uid()) or conversation_id in (select private.my_moderated_conversation_ids()));
create policy "conversation_members: leave or remove" on public.conversation_members for delete to authenticated
  using (user_id = (select auth.uid()) or conversation_id in (select private.my_moderated_conversation_ids()));

create policy "messages: read" on public.messages for select to authenticated
  using (conversation_id in (select private.my_readable_conversation_ids()));
create policy "messages: members post" on public.messages for insert to authenticated
  with check (conversation_id in (select private.my_conversation_ids()));
create policy "messages: author or moderator update" on public.messages for update to authenticated
  using (author_id = (select auth.uid())
         or conversation_id in (select private.my_moderated_conversation_ids())
         or conversation_id in (select c.id from public.conversations c where c.kind <> 'channel'
                                and c.id in (select private.my_conversation_ids())))
  with check (conversation_id in (select private.my_readable_conversation_ids()));

create policy "message_reactions: read" on public.message_reactions for select to authenticated
  using (conversation_id in (select private.my_readable_conversation_ids()));
create policy "message_reactions: members react" on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and conversation_id in (select private.my_conversation_ids()));
create policy "message_reactions: remove own" on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "message_attachments: read" on public.message_attachments for select to authenticated
  using (conversation_id in (select private.my_readable_conversation_ids()));
create policy "message_attachments: members upload" on public.message_attachments for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and conversation_id in (select private.my_conversation_ids()));
create policy "message_attachments: uploader deletes" on public.message_attachments for delete to authenticated
  using (uploaded_by = (select auth.uid()));
