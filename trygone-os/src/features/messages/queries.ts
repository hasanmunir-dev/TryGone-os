import "server-only";
import { cache } from "react";
import { getCurrentUser, type MyOrganization } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getNames } from "@/features/members/directory";

export type ConversationSummary = {
  id: string;
  kind: "direct" | "group" | "channel";
  title: string;
  isPrivate: boolean;
  isMember: boolean;
  myRole: string | null;
  memberIds: string[];
  /** Set for a project's discussion thread. */
  projectKey: string | null;
  /** A project's team-only thread. */
  isInternal: boolean;
  lastMessageAt: string | null;
  unread: number;
};

/** Every conversation the current user can read, with names and unread counts. */
export const getConversations = cache(async (org: MyOrganization): Promise<ConversationSummary[]> => {
  const [user, supabase] = await Promise.all([getCurrentUser(), createClient()]);
  const [conversations, unread] = await Promise.all([
    supabase
      .from("conversations")
      .select(
        "id, kind, name, is_private, is_project_thread, is_internal, last_message_at, projects(key, name), conversation_members(user_id, role)",
      )
      .eq("organization_id", org.id)
      .is("archived_at", null)
      .order("last_message_at", { ascending: false, nullsFirst: false }),
    supabase.rpc("my_unread_counts", { p_organization_id: org.id }),
  ]);
  if (conversations.error) throw new Error(conversations.error.message);
  const unreadById = new Map((unread.data ?? []).map((u) => [u.conversation_id, u.unread]));

  const rows = conversations.data ?? [];
  // Names are only needed for direct messages and unnamed groups.
  const names = await getNames(
    rows.filter((c) => c.kind !== "channel" && !c.is_project_thread).flatMap((c) => c.conversation_members.map((m) => m.user_id)),
  );

  return rows.map((c) => {
    const mine = c.conversation_members.find((m) => m.user_id === user.id);
    const others = c.conversation_members
      .filter((m) => m.user_id !== user.id)
      .map((m) => names.get(m.user_id) ?? "Former member");
    const title = c.is_project_thread
      ? `${c.projects?.name ?? "Project"}${c.is_internal ? " · team" : org.isExternal ? "" : " · clients"}`
      : c.kind === "direct"
        ? (others[0] ?? "Direct message")
        : (c.name ?? (others.join(", ") || "Group"));
    return {
      id: c.id,
      kind: c.kind,
      title,
      isPrivate: c.is_private,
      isMember: Boolean(mine),
      myRole: mine?.role ?? null,
      memberIds: c.conversation_members.map((m) => m.user_id),
      projectKey: c.is_project_thread ? (c.projects?.key ?? null) : null,
      isInternal: c.is_internal,
      lastMessageAt: c.last_message_at,
      unread: unreadById.get(c.id) ?? 0,
    };
  });
});
