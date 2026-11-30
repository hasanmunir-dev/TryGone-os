"use client";

import { useEffect, useEffectEvent } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

// One private Realtime channel per topic, shared by everything on the page that
// listens to it (a conversation's thread and its sidebar row, for example).
// Who may join a topic is decided by RLS on realtime.messages.

export type TopicEvent = {
  /** INSERT, UPDATE, DELETE for database changes, "task" for progress, "chat" for a new message. */
  event: string;
  payload: unknown;
};

type Listener = (message: TopicEvent) => void;
type Entry = { listeners: Set<Listener>; channel: RealtimeChannel | null; closing?: ReturnType<typeof setTimeout> };

const EVENTS = ["INSERT", "UPDATE", "DELETE", "task", "chat"];
const topics = new Map<string, Entry>();
/** Channels still shutting down: the same topic can't be opened until they're gone. */
const leaving = new Map<string, Promise<unknown>>();

function open(topic: string, entry: Entry) {
  const supabase = createClient();
  void Promise.resolve(leaving.get(topic))
    .then(() => supabase.realtime.setAuth()) // private topics need the user's token
    .then(() => {
      if (topics.get(topic) !== entry) return;
      const channel = supabase.channel(topic, { config: { private: true } });
      for (const event of EVENTS) {
        channel.on("broadcast", { event }, (message) => {
          for (const listener of entry.listeners) listener({ event, payload: message.payload });
        });
      }
      entry.channel = channel.subscribe();
    });
}

export function subscribeTopic(topic: string, listener: Listener): () => void {
  let entry = topics.get(topic);
  if (!entry) {
    entry = { listeners: new Set(), channel: null };
    topics.set(topic, entry);
    open(topic, entry);
  }
  clearTimeout(entry.closing);
  entry.listeners.add(listener);
  const mine = entry;

  return () => {
    mine.listeners.delete(listener);
    if (mine.listeners.size) return;
    // Wait a moment: moving between pages often subscribes again at once.
    mine.closing = setTimeout(() => {
      topics.delete(topic);
      if (!mine.channel) return;
      const done = createClient()
        .removeChannel(mine.channel)
        .finally(() => leaving.delete(topic));
      leaving.set(topic, done);
    }, 1000);
  };
}

/** Listen to one or more topics for as long as the component is shown. */
export function useTopics(names: string[], listener: (topic: string, message: TopicEvent) => void) {
  const onMessage = useEffectEvent(listener);
  const key = names.join(" ");
  useEffect(() => {
    if (!key) return;
    const stop = key.split(" ").map((topic) => subscribeTopic(topic, (message) => onMessage(topic, message)));
    return () => stop.forEach((unsubscribe) => unsubscribe());
  }, [key]);
}

/** The row a database change carries, if any. */
export function changedRecord<T>(message: TopicEvent): Partial<T> | undefined {
  const payload = message.payload as { record?: Partial<T> | null; table?: string } | undefined;
  return payload?.record ?? undefined;
}

export const changedTable = (message: TopicEvent) => (message.payload as { table?: string } | undefined)?.table;
