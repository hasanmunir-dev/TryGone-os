"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { showDesktopNotification } from "@/components/shell/browser-notifications";
import { changedTable, useTopics } from "@/lib/realtime/topics";
import { createClient } from "@/lib/supabase/client";
import { isWatching, refreshChatUnread } from "./chat-store";

type ChatAlert = {
  conversation_id: string;
  message_id: string;
  /** false: the person muted it. */
  alert: boolean;
  title: string;
  body: string;
  link: string;
};

/**
 * Runs wherever the notification bell does, so on every signed-in page: marks
 * incoming messages as delivered, keeps the unread badge current, and raises a
 * browser notification for each message the person isn't already looking at.
 *
 * Returns whether the database sends these alerts (migration 20261201000100).
 */
export function useChatAlerts(userId: string) {
  const router = useRouter();
  const working = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const delivered = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void createClient()
        .rpc("mark_chats_delivered")
        .then(({ error }) => {
          if (!error) working.current = true;
        });
    }, 500);
  }, []);

  // Whatever arrived while the app was closed or asleep.
  useEffect(() => {
    delivered();
    const every = setInterval(delivered, 60_000);
    window.addEventListener("online", delivered);
    return () => {
      clearInterval(every);
      window.removeEventListener("online", delivered);
    };
  }, [delivered]);

  useTopics([`user:${userId}`], (_topic, message) => {
    if (changedTable(message) !== "chat") return;
    const chat = message.payload as ChatAlert;
    working.current = true;
    delivered();
    refreshChatUnread();
    if (!chat.alert || isWatching(chat.conversation_id)) return;
    const show = () => router.push(chat.link);
    toast(chat.title, { id: chat.message_id, description: chat.body, action: { label: "Open", onClick: show } });
    showDesktopNotification({ id: chat.message_id, title: chat.title, body: chat.body, onClick: show });
  });

  return useCallback(() => working.current, []);
}
