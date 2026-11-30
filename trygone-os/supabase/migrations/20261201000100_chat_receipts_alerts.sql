-- =============================================================================
-- TryGone OS — 20261201000100 Chat: delivered and seen, mute, unread, alerts
--
-- Requires 20261112000100 … 20261130000300. Safe to run again.
--
-- 1. conversation_states: for each person and conversation, how far messages
--    have been delivered and read, and their notification choice. It covers
--    project discussions too, which have no member rows.
-- 2. Functions to mark read and delivered, count unread chats, show who has
--    seen a message, and mute.
-- 3. Every new message alerts its readers' open apps (for browser
--    notifications), unless they muted the conversation.
-- =============================================================================

create table if not exists public.conversation_states (
  conversation_id  uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null references auth.users (id) on delete cascade,
  delivered_at     timestamptz,
  read_at          timestamptz,
  notify           public.notify_level not null default 'all',
  muted_until      timestamptz,
  -- Older messages don't count as unread (set once, by this migration).
  counted_from     timestamptz,
  -- Has posted here: that makes someone part of a project discussion.
  wrote_at         timestamptz,
  primary key (conversation_id, user_id),
  foreign key (conversation_id, organization_id) references public.conversations (id, organization_id) on delete cascade
);
create index if not exists conversation_states_user_idx on public.conversation_states (user_id, organization_id);

alter table public.conversation_states enable row level security;
revoke all on public.conversation_states from anon, authenticated;
grant select on public.conversation_states to authenticated;
grant all on public.conversation_states to service_role;
-- Only your own row is readable. Everyone else's progress comes from
-- conversation_receipts(), which hides staff from clients.
drop policy if exists "conversation_states: own" on public.conversation_states;
create policy "conversation_states: own" on public.conversation_states for select to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Who takes part in a conversation, and since when. Channels and groups: their
-- members. Project discussions: the project's people, and whoever has written.
-- -----------------------------------------------------------------------------
create or replace function private.chat_participants(p_conversation uuid)
returns table (user_id uuid, since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with conversation as (
    select * from public.conversations where id = p_conversation
  ),
  seats as (
    select cm.user_id, cm.joined_at as since
      from public.conversation_members cm
      join conversation c on c.id = cm.conversation_id and not c.is_project_thread
    union all
    select pm.user_id, pm.created_at
      from public.project_members pm
      join conversation c on c.is_project_thread and c.project_id = pm.project_id
    union all
    select m.user_id, m.joined_at
      from conversation c
      join public.project_role_access pra on pra.project_id = c.project_id
      join public.membership_roles mr on mr.role_id = pra.role_id
      join public.organization_memberships m on m.id = mr.membership_id
     where c.is_project_thread
    union all
    select tm.user_id, tm.created_at
      from conversation c
      join public.projects p on p.id = c.project_id
      join public.team_members tm on tm.team_id = p.team_id
     where c.is_project_thread
    union all
    select p.lead_user_id, p.created_at
      from conversation c
      join public.projects p on p.id = c.project_id
     where c.is_project_thread and p.lead_user_id is not null
    union all
    select st.user_id, m.joined_at
      from conversation c
      join public.conversation_states st on st.conversation_id = c.id and st.wrote_at is not null
      join public.organization_memberships m
        on m.organization_id = c.organization_id and m.user_id = st.user_id
     where c.is_project_thread
  )
  select s.user_id, min(s.since)
    from seats s
    cross join conversation c
    join public.organization_memberships m
      on m.organization_id = c.organization_id and m.user_id = s.user_id and m.status = 'active'
   where not c.is_project_thread
      or (private.user_can_access_project(s.user_id, c.project_id)
          and (not c.is_internal or not private.user_is_external(s.user_id, c.organization_id)))
   group by s.user_id;
$$;
revoke execute on function private.chat_participants(uuid) from public, anon, authenticated;

-- Silenced here, for now or for good.
create or replace function private.chat_muted(p_user uuid, p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.conversation_states s
                  where s.conversation_id = p_conversation and s.user_id = p_user
                    and (s.notify = 'none' or s.muted_until > now()));
$$;
revoke execute on function private.chat_muted(uuid, uuid) from public, anon, authenticated;

-- Should this person's browser tell them about a message here?
create or replace function private.chat_alerts(p_user uuid, p_conversation uuid, p_mentioned boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.notification_preferences p
                      where p.user_id = p_user and p.category = 'messaging' and not p.in_app)
     and not private.chat_muted(p_user, p_conversation)
     and (p_mentioned
          or not exists (select 1 from public.conversation_states s
                          where s.conversation_id = p_conversation and s.user_id = p_user
                            and s.notify = 'mentions'));
$$;
revoke execute on function private.chat_alerts(uuid, uuid, boolean) from public, anon, authenticated;

-- Markdown marks mean nothing in a notification.
create or replace function private.plain_text(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
           regexp_replace(
             regexp_replace(coalesce(p_text, ''), '\[([^\]]*)\]\([^)]*\)', '\1', 'g'),
             '(\*\*|~~|\+\+|`+)', '', 'g'),
           '\s+', ' ', 'g'));
$$;

-- -----------------------------------------------------------------------------
-- Mark read and delivered
-- -----------------------------------------------------------------------------
create or replace function public.mark_conversation_read(p_conversation_id uuid, p_up_to timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org  uuid;
  v_at   timestamptz := least(p_up_to, now());
begin
  select organization_id into v_org from public.conversations
   where id = p_conversation_id and id in (select private.my_readable_conversation_ids());
  if v_org is null or v_at is null then
    return;
  end if;
  insert into public.conversation_states as s (conversation_id, organization_id, user_id, delivered_at, read_at)
  values (p_conversation_id, v_org, v_user, v_at, v_at)
  on conflict (conversation_id, user_id) do update
    set read_at = greatest(s.read_at, excluded.read_at),
        delivered_at = greatest(s.delivered_at, excluded.delivered_at)
    where s.read_at is distinct from greatest(s.read_at, excluded.read_at);
  update public.conversation_members set last_read_at = v_at
   where conversation_id = p_conversation_id and user_id = v_user
     and last_read_at is distinct from greatest(last_read_at, v_at);
  -- Opening the chat deals with its notifications too.
  update public.notifications set read_at = now()
   where user_id = v_user and read_at is null and category = 'messaging'
     and data ->> 'conversation_id' = p_conversation_id::text;
end;
$$;
revoke execute on function public.mark_conversation_read(uuid, timestamptz) from public, anon;
grant execute on function public.mark_conversation_read(uuid, timestamptz) to authenticated;

-- The app is open: everything sent to me so far has arrived.
create or replace function public.mark_chats_delivered()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.conversation_states as s (conversation_id, organization_id, user_id, delivered_at)
  select c.id, c.organization_id, (select auth.uid()), latest.at
    from public.conversations c
    cross join lateral (
      select max(m.created_at) as at from public.messages m
       where m.conversation_id = c.id and m.deleted_at is null
         and m.author_id is distinct from (select auth.uid())
    ) latest
   where c.id in (select private.my_conversation_ids())
     and latest.at is not null
     and not exists (select 1 from public.conversation_states x
                      where x.conversation_id = c.id and x.user_id = (select auth.uid())
                        and x.delivered_at >= latest.at)
  on conflict (conversation_id, user_id) do update
    set delivered_at = greatest(s.delivered_at, excluded.delivered_at);
$$;
revoke execute on function public.mark_chats_delivered() from public, anon;
grant execute on function public.mark_chats_delivered() to authenticated;

-- Unread messages in each of my conversations, project discussions included.
create or replace function public.my_chat_unread(p_organization_id uuid)
returns table (conversation_id uuid, unread integer, mentions integer, muted boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id,
         count(m.id)::integer,
         count(m.id) filter (where (select auth.uid()) = any (m.mentioned_user_ids))::integer,
         coalesce(bool_or(s.notify = 'none' or s.muted_until > now()), false)
    from public.conversations c
    cross join lateral (
      select p.since from private.chat_participants(c.id) p where p.user_id = (select auth.uid())
    ) me
    left join public.conversation_states s
      on s.conversation_id = c.id and s.user_id = (select auth.uid())
    left join public.messages m
      on m.conversation_id = c.id and m.parent_id is null and m.deleted_at is null
     and m.author_id is distinct from (select auth.uid())
     and m.created_at > greatest(coalesce(s.read_at, me.since), s.counted_from, me.since)
   where c.organization_id = p_organization_id and c.archived_at is null
     and c.id in (select private.my_conversation_ids())
   group by c.id;
$$;
revoke execute on function public.my_chat_unread(uuid) from public, anon;
grant execute on function public.my_chat_unread(uuid) to authenticated;

-- How far everyone else has got. Clients learn that staff have read a message,
-- never which of them.
create or replace function public.conversation_receipts(p_conversation_id uuid)
returns table (user_id uuid, since timestamptz, delivered_at timestamptz, read_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when private.user_is_external((select auth.uid()), c.organization_id)
                and not private.user_is_external(p.user_id, c.organization_id) then null
           else p.user_id
         end,
         p.since, s.delivered_at, s.read_at
    from public.conversations c
    cross join lateral private.chat_participants(c.id) p
    left join public.conversation_states s on s.conversation_id = c.id and s.user_id = p.user_id
   where c.id = p_conversation_id
     and c.id in (select private.my_readable_conversation_ids())
     and p.user_id <> (select auth.uid());
$$;
revoke execute on function public.conversation_receipts(uuid) from public, anon;
grant execute on function public.conversation_receipts(uuid) to authenticated;

-- 'all', 'mentions' or 'none', optionally muted for a while.
create or replace function public.set_conversation_notifications(
  p_conversation_id uuid,
  p_notify          public.notify_level,
  p_muted_until     timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.conversations
   where id = p_conversation_id and id in (select private.my_conversation_ids());
  if v_org is null then
    raise exception 'Join the conversation first' using errcode = '42501';
  end if;
  insert into public.conversation_states (conversation_id, organization_id, user_id, notify, muted_until)
  values (p_conversation_id, v_org, (select auth.uid()), p_notify, p_muted_until)
  on conflict (conversation_id, user_id) do update
    set notify = excluded.notify, muted_until = excluded.muted_until;
end;
$$;
revoke execute on function public.set_conversation_notifications(uuid, public.notify_level, timestamptz) from public, anon;
grant execute on function public.set_conversation_notifications(uuid, public.notify_level, timestamptz) to authenticated;

-- The sender's ticks change when someone's progress does. No names are sent.
create or replace function private.broadcast_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.delivered_at is not distinct from old.delivered_at
     and new.read_at is not distinct from old.read_at then
    return null;
  end if;
  if new.delivered_at is not null or new.read_at is not null then
    perform realtime.send(jsonb_build_object('table', 'conversation_states'), 'UPDATE',
                          'conversation:' || new.conversation_id, true);
  end if;
  return null;
end;
$$;
drop trigger if exists conversation_states_broadcast on public.conversation_states;
create trigger conversation_states_broadcast after insert or update on public.conversation_states
  for each row execute function private.broadcast_receipt();

-- -----------------------------------------------------------------------------
-- Alert every reader's open app about a new message
-- -----------------------------------------------------------------------------
create or replace function private.alert_new_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv    public.conversations;
  v_project text;
  v_org     public.organizations;
  v_author  text;
  v_sender  text;
  v_title   text;
  v_reader  record;
begin
  if new.parent_id is not null or new.deleted_at is not null then
    return null;
  end if;
  -- Whoever writes has read what came before.
  if new.author_id is not null then
    insert into public.conversation_states as s
      (conversation_id, organization_id, user_id, delivered_at, read_at, wrote_at)
    values (new.conversation_id, new.organization_id, new.author_id, new.created_at, new.created_at, new.created_at)
    on conflict (conversation_id, user_id) do update
      set delivered_at = greatest(s.delivered_at, excluded.delivered_at),
          read_at = greatest(s.read_at, excluded.read_at),
          wrote_at = coalesce(s.wrote_at, excluded.wrote_at);
  end if;
  select * into v_conv from public.conversations where id = new.conversation_id;
  select * into v_org from public.organizations where id = new.organization_id;
  select name into v_project from public.projects where id = v_conv.project_id;
  select coalesce(full_name, email) into v_author from public.profiles where id = new.author_id;
  for v_reader in
    select p.user_id from private.chat_participants(new.conversation_id) p
     where p.user_id is distinct from new.author_id
  loop
    -- Clients are told the organization's name, never a staff member's.
    v_sender := case
      when private.user_is_external(v_reader.user_id, new.organization_id)
           and not private.user_is_external(new.author_id, new.organization_id) then v_org.name || ' team'
      else coalesce(v_author, 'Someone')
    end;
    v_title := case
      when v_conv.is_project_thread then v_sender || ' · ' || coalesce(v_project, 'Project')
      when v_conv.kind = 'direct' then v_sender
      else v_sender || ' · ' || case when v_conv.kind = 'channel' then '#' else '' end || coalesce(v_conv.name, 'Group')
    end;
    perform realtime.send(
      jsonb_build_object(
        'table', 'chat',
        'conversation_id', new.conversation_id,
        'message_id', new.id,
        'organization_id', new.organization_id,
        'alert', private.chat_alerts(v_reader.user_id, new.conversation_id,
                                     v_reader.user_id = any (new.mentioned_user_ids)),
        'title', v_title,
        'body', left(private.plain_text(new.body), 180),
        'link', '/o/' || v_org.slug || '/messages/' || new.conversation_id),
      'chat', 'user:' || v_reader.user_id, true);
  end loop;
  return null;
end;
$$;
drop trigger if exists messages_zz_alert on public.messages;
create trigger messages_zz_alert after insert on public.messages
  for each row execute function private.alert_new_message();

-- -----------------------------------------------------------------------------
-- The notification list respects the same choices
-- -----------------------------------------------------------------------------
create or replace function private.notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_slug text;
  v_name text;
  v_user uuid;
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  if v_conv.kind <> 'direct' then
    return null;
  end if;
  select slug into v_slug from public.organizations where id = new.organization_id;
  select coalesce(full_name, email) into v_name from public.profiles where id = new.author_id;
  for v_user in
    select cm.user_id from public.conversation_members cm
     where cm.conversation_id = new.conversation_id and cm.user_id is distinct from new.author_id
  loop
    continue when v_user = any (new.mentioned_user_ids);  -- already notified as a mention
    continue when private.chat_muted(v_user, new.conversation_id);
    -- One unread notification per conversation, however many messages arrive.
    continue when exists (select 1 from public.notifications n
                          where n.user_id = v_user and n.type = 'message.direct' and n.read_at is null
                            and n.data ->> 'conversation_id' = new.conversation_id::text);
    perform private.notify(
      v_user, new.organization_id, 'messaging', 'message.direct',
      'New message from ' || coalesce(v_name, 'a colleague'), left(private.plain_text(new.body), 280),
      '/o/' || v_slug || '/messages/' || new.conversation_id,
      jsonb_build_object('conversation_id', new.conversation_id));
  end loop;
  return null;
end;
$$;

create or replace function private.notify_message_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv    public.conversations;
  v_project public.projects;
  v_slug    text;
  v_user    uuid;
begin
  if coalesce(array_length(new.mentioned_user_ids, 1), 0) = 0 then
    return null;
  end if;
  select * into v_conv from public.conversations where id = new.conversation_id;
  select * into v_project from public.projects where id = v_conv.project_id;
  select slug into v_slug from public.organizations where id = new.organization_id;
  foreach v_user in array new.mentioned_user_ids loop
    continue when private.chat_muted(v_user, new.conversation_id);
    perform private.notify(
      v_user, new.organization_id, 'messaging', 'message.mentioned',
      'You were mentioned in ' || case when v_conv.is_project_thread then v_project.name
                                       else coalesce('#' || v_conv.name, 'a conversation') end,
      left(private.plain_text(new.body), 280),
      case when v_conv.is_project_thread
           then '/o/' || v_slug || '/projects/' || v_project.key || '/discussion'
                || case when v_conv.is_internal then '?tab=team' else '?tab=client' end
           else '/o/' || v_slug || '/messages/' || new.conversation_id || '?m=' || new.id end,
      jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id),
      'MESSAGE_MENTION',
      'message.mentioned:' || new.id || ':' || v_user
    );
  end loop;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Carry over what is already known. Old messages don't turn unread.
-- -----------------------------------------------------------------------------
insert into public.conversation_states
  (conversation_id, organization_id, user_id, delivered_at, read_at, notify, muted_until)
select cm.conversation_id, cm.organization_id, cm.user_id, cm.last_read_at, cm.last_read_at, cm.notify, cm.muted_until
  from public.conversation_members cm
on conflict (conversation_id, user_id) do nothing;

insert into public.conversation_states (conversation_id, organization_id, user_id, wrote_at)
select m.conversation_id, m.organization_id, m.author_id, min(m.created_at)
  from public.messages m
  join public.conversations c on c.id = m.conversation_id and c.is_project_thread
  join public.organization_memberships om
    on om.organization_id = m.organization_id and om.user_id = m.author_id
 where m.deleted_at is null
 group by m.conversation_id, m.organization_id, m.author_id
on conflict (conversation_id, user_id) do nothing;

insert into public.conversation_states as s (conversation_id, organization_id, user_id, counted_from)
select c.id, c.organization_id, p.user_id, now()
  from public.conversations c
  cross join lateral private.chat_participants(c.id) p
 where c.is_project_thread
on conflict (conversation_id, user_id) do update
  set counted_from = coalesce(s.counted_from, excluded.counted_from);
