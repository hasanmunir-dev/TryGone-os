-- Whoever creates a channel or group owns it.
--
-- guard_conversation_member() turns a person's own membership into "member"
-- unless they already moderate the conversation, so nobody can promote
-- themselves by joining. It also caught the row added for the creator, which
-- left everyone without channels.manage unable to run their own channel.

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
       and new.conversation_id not in (select private.my_moderated_conversation_ids())
       -- The first member of a conversation, when they created it, stays owner.
       and not (
         new.role = 'owner'
         and exists (select 1 from public.conversations c
                      where c.id = new.conversation_id and c.created_by = new.user_id
                        and c.kind <> 'direct' and not c.is_project_thread)
         and not exists (select 1 from public.conversation_members cm
                          where cm.conversation_id = new.conversation_id)
       ) then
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

-- Give existing creators back the conversations that have no owner.
update public.conversation_members cm
   set role = 'owner'
  from public.conversations c
 where c.id = cm.conversation_id
   and c.created_by = cm.user_id
   and c.kind <> 'direct'
   and not c.is_project_thread
   and cm.role = 'member'
   and not exists (select 1 from public.conversation_members o
                    where o.conversation_id = c.id and o.role = 'owner');
