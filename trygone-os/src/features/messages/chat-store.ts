"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

// What the whole page knows about chats: unread counts, and which
// conversation is on screen.

export type Unread = { unread: number; mentions: number; muted: boolean };

let current: { organizationId: string; rows: Map<string, Unread> } | null = null;
let wanted: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let asked = 0;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

async function load() {
  const organizationId = wanted;
  if (!organizationId) return;
  const request = ++asked;
  const { data, error } = await createClient().rpc("my_chat_unread", { p_organization_id: organizationId });
  // A newer question was asked while waiting.
  if (error || request !== asked) return;
  current = { organizationId, rows: new Map(data.map((r) => [r.conversation_id, r])) };
  changed();
}

/** Ask again soon. Several events at once cause one request. */
export function refreshChatUnread() {
  clearTimeout(timer);
  timer = setTimeout(() => void load(), 400);
}

/**
 * Unread counts of an organization's conversations, kept current by message
 * alerts and read marks, and checked again every minute. null: not known (yet).
 */
export function useChatUnread(organizationId: string) {
  useEffect(() => {
    wanted = organizationId;
    refreshChatUnread();
    const every = setInterval(refreshChatUnread, 60_000);
    window.addEventListener("focus", refreshChatUnread);
    return () => {
      clearInterval(every);
      window.removeEventListener("focus", refreshChatUnread);
    };
  }, [organizationId]);
  return useSyncExternalStore(
    subscribe,
    () => (current?.organizationId === organizationId ? current.rows : null),
    () => null,
  );
}

// Which conversations are open in this tab.
const open = new Map<string, number>();

export function watchConversation(id: string) {
  open.set(id, (open.get(id) ?? 0) + 1);
  changed();
  return () => {
    const left = (open.get(id) ?? 1) - 1;
    if (left) open.set(id, left);
    else open.delete(id);
    changed();
  };
}

/** Is the person looking at this conversation right now? */
export const isWatching = (id: string) => open.has(id) && document.visibilityState === "visible" && document.hasFocus();

export function useOpenConversations() {
  const key = useSyncExternalStore(
    subscribe,
    () => [...open.keys()].sort().join(" "),
    () => "",
  );
  return new Set(key.split(" "));
}
