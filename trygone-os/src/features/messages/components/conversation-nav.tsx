"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BellOffIcon, FolderKanbanIcon, HashIcon, LockIcon, UserIcon, UsersIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { mergeSearch, useLiveSearch } from "@/components/filters/use-url-filters";
import { changedRecord, changedTable, useTopics } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import { useChatUnread } from "../chat-store";
import type { ConversationSummary } from "../queries";

/**
 * Two panes filling the screen below the header, each scrolling on its own.
 * On phones: the list, or the open conversation.
 */
export function MessagesFrame({
  base,
  list,
  children,
}: {
  base: string;
  list: React.ReactNode;
  children: React.ReactNode;
}) {
  const open = usePathname() !== base;
  return (
    // Cancels the page padding, and takes exactly the height under the header.
    <div className="-mx-4 -my-6 grid h-[calc(100dvh-3.5rem)] grid-rows-[minmax(0,1fr)] sm:-mx-6 md:h-[calc(100dvh-4.5rem)] md:grid-cols-[18rem_minmax(0,1fr)] lg:-mx-8">
      <aside
        aria-label="Conversations"
        className={cn("min-h-0 space-y-4 overflow-y-auto overscroll-contain p-3 md:border-r", open && "hidden md:block")}
      >
        {list}
      </aside>
      <div className={cn("flex min-h-0 min-w-0 flex-col p-3 sm:p-4", !open && "hidden md:flex")}>{children}</div>
    </div>
  );
}

const MAX_LIVE = 80; // Realtime channels one browser tab keeps open

/**
 * The conversation list, live: a new message moves its conversation to the top
 * and counts it as unread at once, then fresh data is fetched.
 */
export function ConversationList({
  orgBase,
  organizationId,
  userId,
  conversations,
  showEmptyDirect,
}: {
  orgBase: string;
  organizationId: string;
  userId: string;
  conversations: ConversationSummary[];
  showEmptyDirect: boolean;
}) {
  const router = useRouter();
  const current = usePathname();
  // The search is in the URL and stays while moving between conversations.
  const [search, setSearch] = useLiveSearch("chat");
  const keep = search ? mergeSearch("", { chat: search }) : "";
  const counts = useChatUnread(organizationId);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Messages that arrived since the server rendered this list.
  const [live, setLive] = useState(() => ({ source: conversations, arrived: new Map<string, { at: string; unread: number }>() }));

  const mine = conversations.filter((c) => c.isMember || c.projectKey);
  const topics = [...mine.slice(0, MAX_LIVE).map((c) => `conversation:${c.id}`), `user:${userId}`];

  useTopics(topics, (topic, event) => {
    const table = changedTable(event);
    const refreshSoon = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 600);
    };
    // A notification may be about a conversation that is new to this list.
    if (topic.startsWith("user:")) {
      if (event.event === "INSERT") refreshSoon();
      return;
    }
    if (table === "conversation_members" && event.event === "UPDATE") return; // read cursors
    if (table === "conversation_states" || table === "chat") return; // ticks and alerts
    const row = changedRecord<{ conversation_id: string; author_id: string; created_at: string }>(event);
    if (table === "messages" && event.event === "INSERT" && row?.conversation_id && row.created_at) {
      const { conversation_id: id, created_at: at, author_id: author } = row;
      setLive((previous) => {
        const arrived = new Map(previous.source === conversations ? previous.arrived : []);
        arrived.set(id, { at, unread: (arrived.get(id)?.unread ?? 0) + (author === userId ? 0 : 1) });
        return { source: conversations, arrived };
      });
    }
    refreshSoon();
  });

  const items = conversations
    .map((c) => {
      const news = live.source === conversations ? live.arrived.get(c.id) : undefined;
      const known = counts?.get(c.id);
      return {
        ...c,
        lastMessageAt: news?.at ?? c.lastMessageAt,
        // The page's own count is newer than the one rendered with it.
        unread: known?.unread ?? c.unread + (news?.unread ?? 0),
        muted: known?.muted ?? c.muted,
      };
    })
    .sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""))
    .filter((c) => c.title.toLowerCase().includes(search.trim().toLowerCase()));
  const member = items.filter((c) => c.isMember && !c.projectKey);

  const section = (title: string, list: ConversationSummary[], empty?: string) =>
    list.length || empty ? (
      <nav aria-label={title}>
        <h2 className="mb-1 px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
        {list.length ? (
          <ul>
            {list.map((c) => {
              const href = `${orgBase}/messages/${c.id}`;
              const Icon = c.projectKey
                ? FolderKanbanIcon
                : c.kind === "channel"
                  ? c.isPrivate
                    ? LockIcon
                    : HashIcon
                  : c.kind === "direct"
                    ? UserIcon
                    : UsersIcon;
              const active = current === href;
              const unread = active ? 0 : c.unread;
              return (
                <li key={c.id}>
                  <Link
                    href={`${href}${keep}`}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                      active ? "bg-secondary font-medium" : "hover:bg-muted",
                      unread > 0 && "font-semibold",
                    )}
                  >
                    <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{c.title}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-1.5">
                      {c.muted ? <BellOffIcon role="img" aria-label="Muted" className="size-3 text-muted-foreground" /> : null}
                      {unread > 0 ? (
                        <span
                          className={cn(
                            "rounded-full px-1.5 text-[0.65rem] leading-4 text-white",
                            c.muted ? "bg-muted-foreground" : "bg-clay",
                          )}
                        >
                          {unread > 99 ? "99+" : unread}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-2 text-sm text-muted-foreground">{empty}</p>
        )}
      </nav>
    ) : null;

  return (
    <>
      <Input
        type="search"
        aria-label="Search conversations"
        placeholder="Search conversations"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="bg-background"
      />
      {search && !items.length ? <p className="px-2 text-sm text-muted-foreground">No conversations match.</p> : null}
      {section("Channels", member.filter((c) => c.kind === "channel"))}
      {section(
        "Direct messages and groups",
        member.filter((c) => c.kind !== "channel"),
        showEmptyDirect && !search ? "No conversations yet." : undefined,
      )}
      {section("Projects", items.filter((c) => c.projectKey))}
      {section("Channels you can join", items.filter((c) => c.kind === "channel" && !c.isMember && !c.isPrivate))}
    </>
  );
}
