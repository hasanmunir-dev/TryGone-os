-- =============================================================================
-- TryGone OS — 1200 Realtime
--
-- We use Realtime Broadcast from the database (private channels), not
-- Postgres Changes: one trigger publishes each change to a topic, and RLS on
-- realtime.messages decides who may join that topic. This scales with
-- subscribers far better than per-subscriber RLS checks on table changes.
--
-- Topics
--   conversation:{id}  messages, reactions, read cursors; typing + presence (client broadcast)
--   project:{id}       tasks, comments, assignees
--   user:{id}          notifications, job progress
--   org:{id}           presence ("who is online"); client broadcast only
--
-- Client: supabase.channel('conversation:<id>', { config: { private: true } })
-- In the dashboard, Realtime settings: disable "Allow public access" so every
-- channel is private.
-- =============================================================================

create or replace function private.broadcast_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row   record := coalesce(new, old);
  v_topic text;
begin
  v_topic := case tg_argv[0]
    when 'conversation' then 'conversation:' || (to_jsonb(v_row) ->> 'conversation_id')
    when 'project'      then 'project:' || (to_jsonb(v_row) ->> 'project_id')
    when 'user'         then 'user:' || (to_jsonb(v_row) ->> tg_argv[1])
  end;
  if v_topic is not null then
    perform realtime.broadcast_changes(v_topic, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  end if;
  return null;
end;
$$;

create trigger messages_broadcast after insert or update or delete on public.messages
  for each row execute function private.broadcast_change('conversation');
create trigger message_reactions_broadcast after insert or delete on public.message_reactions
  for each row execute function private.broadcast_change('conversation');
create trigger conversation_members_broadcast after insert or update or delete on public.conversation_members
  for each row execute function private.broadcast_change('conversation');

create trigger tasks_broadcast after insert or update or delete on public.tasks
  for each row execute function private.broadcast_change('project');
create trigger task_comments_broadcast after insert or update or delete on public.task_comments
  for each row execute function private.broadcast_change('project');
create trigger task_assignees_broadcast after insert or delete on public.task_assignees
  for each row execute function private.broadcast_change('project');

create trigger notifications_broadcast after insert or update on public.notifications
  for each row execute function private.broadcast_change('user', 'user_id');
create trigger jobs_broadcast after insert or update on public.jobs
  for each row execute function private.broadcast_change('user', 'requested_by');

-- -----------------------------------------------------------------------------
-- Channel authorization
-- -----------------------------------------------------------------------------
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
    when 'user' then
      return not p_send and v_id = (select auth.uid());
    when 'org' then
      return v_id in (select private.my_org_ids());
    else
      return false;
  end case;
end;
$$;

-- realtime.messages already has RLS enabled in every Supabase project.
create policy "realtime: receive on authorized topics" on realtime.messages for select to authenticated
  using (private.can_join_topic((select realtime.topic()), false));

-- Clients may send typing indicators / presence only where they participate.
create policy "realtime: send on authorized topics" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension in ('broadcast', 'presence')
              and private.can_join_topic((select realtime.topic()), true));
