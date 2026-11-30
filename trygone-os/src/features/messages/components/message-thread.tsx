"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2Icon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Attachments } from "@/components/files/attachments";
import { rememberUpload } from "@/components/files/file-data";
import { Markdown } from "@/components/markdown/markdown";
import { UserAvatar } from "@/components/shell/user-avatar";
import { createClient } from "@/lib/supabase/client";
import { flushEmails } from "@/features/email/actions";
import { removeOrgFiles, uploadOrgFile } from "@/lib/files";
import { changedRecord, changedTable, useTopics } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import { refreshChatUnread, useChatUnread, watchConversation } from "../chat-store";
import { ChatDetails, type ChatInfo, type ChatPerson, type DetailsTab } from "./chat-details";
import { ChatHeader, type ChatHeaderProps } from "./chat-header";
import { Composer, type ComposerDraft, type ComposerHandle } from "./composer";
import { MessageStatus, SendingMark, type Receipt } from "./message-status";

type Props = {
  conversationId: string;
  organizationId: string;
  userId: string;
  /** Members post; others only read. */
  canPost: boolean;
  /** Moderators may delete other people's messages. */
  canModerate?: boolean;
  /** People who can be notified with a mention. */
  people?: ChatPerson[];
  /** Describes the conversation for its details panel and search. */
  info: ChatInfo;
  /** The name at the top, which opens the details. */
  header?: ChatHeaderProps;
  /** Between the name and the messages. */
  toolbar?: React.ReactNode;
  placeholder?: string;
  /**
   * For clients: authors who aren't in `people` (the staff) are shown under
   * this name instead of their own.
   */
  staffLabel?: string;
  /** Sizing: the thread fills the height it is given. */
  className?: string;
};

type Attachment = { id: string; storage_path: string; file_name: string; mime_type: string | null; size_bytes: number | null };
type Message = {
  id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  message_attachments: Attachment[];
  author?: { full_name: string | null; email: string; avatar_path?: string | null };
};
/** A message on its way. `key` becomes its id, so it is never shown twice. */
type Sending = ComposerDraft & { key: string };

const noopSubscribe = () => () => {};
/** Is this tab on screen? Messages count as read only then. */
const onVisibility = (listener: () => void) => {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
};
const PAGE = 100;
/** Messages from one person this close together share a name and avatar. */
const GROUP_MS = 5 * 60_000;

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const calendar = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
function dayLabel(date: Date) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : calendar.format(date);
}

const MAX_BODY_PLACEHOLDER = 500;
/** A message sent without words is stored as its file names (a body is required). */
const fileNames = (files: { name: string }[]) => files.map((f) => f.name).join(", ").slice(0, MAX_BODY_PLACEHOLDER);

/** Is the body only those file names? Then the files speak for themselves. */
function onlyNames(message: Message) {
  const names = message.message_attachments.map((a) => a.file_name);
  if (!names.length) return false;
  const length = names.reduce((n, name) => n + name.length, 2 * (names.length - 1));
  if (message.body.length !== Math.min(length, MAX_BODY_PLACEHOLDER)) return false;
  return length > MAX_BODY_PLACEHOLDER || names.every((name) => message.body.includes(name));
}

const chatName = (info: ChatInfo) => (info.kind === "channel" ? `# ${info.title}` : info.title);

/** Mounts on the client only (see NotificationsBell for why). */
export function MessageThread(props: Props) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return mounted ? (
    <LiveThread {...props} />
  ) : (
    // The name is there from the start, so nothing jumps.
    <div className={cn("flex min-h-0 flex-col gap-3", props.className)}>
      <ChatHeader {...props.header} title={chatName(props.info)} />
      {props.toolbar}
      <p className="text-sm text-muted-foreground">Loading…</p>
    </div>
  );
}

/**
 * One conversation. Reads and writes go straight to Supabase under RLS; new
 * messages arrive over the private Realtime topic conversation:{id}, with
 * slow polling as a fallback.
 */
function LiveThread({
  conversationId,
  organizationId,
  userId,
  canPost,
  canModerate,
  people = [],
  placeholder = "Write a message",
  staffLabel,
  info,
  header,
  toolbar,
  className,
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(PAGE);
  // Invalidating ["thread", id] also covers every page size.
  const queryKey = useMemo(() => ["thread", conversationId], [conversationId]);
  const [sending, setSending] = useState<Sending[]>([]);
  const [dragging, setDragging] = useState(false);
  const [details, setDetails] = useState<DetailsTab | null>(null);
  /** A message found by search, to scroll to and mark. */
  const [found, setFound] = useState<string | null>(null);
  const onScreen = useSyncExternalStore(onVisibility, () => document.visibilityState === "visible", () => false);
  const muted = useChatUnread(organizationId)?.get(conversationId)?.muted;
  useEffect(() => watchConversation(conversationId), [conversationId]);
  const composer = useRef<ComposerHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: [...queryKey, limit],
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Message[]> => {
      const { data: messages, error } = await supabase
        .from("messages")
        .select("id, author_id, body, created_at, message_attachments(id, storage_path, file_name, mime_type, size_bytes)")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null)
        .is("parent_id", null)
        .order("created_at", { ascending: false })
        .order("created_at", { referencedTable: "message_attachments" })
        .limit(limit);
      if (error) throw error;
      const ids = [...new Set(messages.map((m) => m.author_id).filter((id) => id !== null))];
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_path")
        .in("id", ids);
      if (profileError) throw profileError;
      const authors = new Map(profiles.map((p) => [p.id, p]));
      return messages.reverse().map((m) => ({ ...m, author: m.author_id ? authors.get(m.author_id) : undefined }));
    },
  });

  /** Change every loaded page of this thread without waiting for a fetch. */
  const patch = (change: (messages: Message[]) => Message[]) =>
    queryClient.setQueriesData<Message[]>({ queryKey }, (messages) => messages && change(messages));
  /**
   * Fetch again. A fetch already under way is dropped: it may have started
   * before the change, and while the thread first loads it would be reused.
   */
  const refresh = async () => {
    await queryClient.cancelQueries({ queryKey });
    await queryClient.invalidateQueries({ queryKey });
  };
  const insert = (message: Message) =>
    patch((messages) =>
      messages.some((m) => m.id === message.id)
        ? messages
        : [...messages, message].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    );

  // How far everyone else has got, for the ticks.
  const receiptsKey = useMemo(() => ["receipts", conversationId], [conversationId]);
  const { data: receipts } = useQuery({
    queryKey: receiptsKey,
    refetchInterval: 30_000,
    staleTime: 0,
    retry: false,
    queryFn: async (): Promise<Receipt[]> => {
      const { data, error } = await supabase.rpc("conversation_receipts", { p_conversation_id: conversationId });
      if (error) throw error;
      return data;
    },
  });

  useTopics([`conversation:${conversationId}`], (_topic, event) => {
    if (changedTable(event) === "conversation_states") {
      void queryClient.invalidateQueries({ queryKey: receiptsKey });
      return;
    }
    if (changedTable(event) !== "messages" && changedTable(event) !== "message_attachments") return;
    const row = changedRecord<Message & { deleted_at: string | null; parent_id: string | null }>(event);
    if (changedTable(event) === "messages" && row?.id) {
      if (row.deleted_at) {
        patch((messages) => messages.filter((m) => m.id !== row.id));
      } else if (event.event === "INSERT" && !row.parent_id && row.created_at && row.body !== undefined) {
        // Show it now, under a name we already know; the fetch below fills in the rest.
        const known = data?.find((m) => m.author_id === row.author_id)?.author;
        const person = people.find((p) => p.userId === row.author_id);
        if (row.author_id !== userId && (known || person || staffLabel)) {
          insert({
            id: row.id,
            author_id: row.author_id ?? null,
            body: row.body,
            created_at: row.created_at,
            message_attachments: [],
            author: known ?? (person ? { full_name: person.name, email: person.name } : undefined),
          });
        }
      }
    }
    void refresh();
  });

  // A message with files is shown as "sending" until its files are attached.
  const unfinished = new Set(sending.filter((d) => d.files.length).map((d) => d.key));
  const messages = data?.filter((m) => !unfinished.has(m.id));
  const waiting = sending.filter((d) => !messages?.some((m) => m.id === d.key));
  const last = messages?.at(-1);
  const lastId = last?.id;
  const lastAt = last?.created_at;

  // Follow new messages, unless the person has scrolled up to read older ones.
  // Only the list scrolls, never the page.
  const follow = useCallback(() => {
    const list = scroller.current;
    if (list && atBottom.current) list.scrollTop = list.scrollHeight;
  }, []);
  useLayoutEffect(follow, [follow, lastId, waiting.length, isLoading]);
  // Pictures and file previews arrive after their message and push it up.
  const content = useCallback(
    (node: HTMLUListElement | null) => {
      if (!node) return;
      const observer = new ResizeObserver(follow);
      observer.observe(node);
      // The list also loses height when the message box grows.
      observer.observe(node.parentElement!);
      return () => observer.disconnect();
    },
    [follow],
  );

  // Seen: the newest message is on screen in a visible tab.
  useEffect(() => {
    if (!lastAt || !onScreen) return;
    void supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId, p_up_to: lastAt }).then(({ error }) => {
      if (!error) return refreshChatUnread();
      // Before migration 20261201000100: members keep a read cursor only.
      void supabase
        .from("conversation_members")
        .update({ last_read_at: lastAt })
        .eq("conversation_id", conversationId)
        .eq("user_id", userId)
        .then();
    });
  }, [supabase, conversationId, userId, lastAt, onScreen]);

  // Scroll to a message chosen in the search, once it is loaded.
  const foundLoaded = Boolean(found && messages?.some((m) => m.id === found));
  useEffect(() => {
    if (!found || !foundLoaded) return;
    // After the panel has closed and given up the focus.
    const show = setTimeout(() => {
      atBottom.current = false;
      document.getElementById(`message-${found}`)?.scrollIntoView({ block: "center" });
    }, 250);
    const fade = setTimeout(() => setFound(null), 3000);
    return () => {
      clearTimeout(show);
      clearTimeout(fade);
    };
  }, [found, foundLoaded]);

  async function jumpTo(id: string, createdAt: string) {
    setDetails(null);
    atBottom.current = false;
    setFound(id);
    if (messages?.some((m) => m.id === id)) return;
    // Load far enough back to include it.
    const { count } = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId)
      .is("deleted_at", null)
      .is("parent_id", null)
      .gte("created_at", createdAt);
    if (count) setLimit((n) => Math.max(n, Math.ceil((count + 10) / PAGE) * PAGE));
  }

  const names = new Map(people.map((p) => [p.userId, p.name]));

  const send = useMutation({
    mutationFn: async (draft: Sending) => {
      // Files first, so the message and its pictures appear together.
      const uploaded: { file: File; path: string }[] = [];
      const failed: string[] = [];
      for (const file of draft.files) {
        try {
          const path = await uploadOrgFile(supabase, `${organizationId}/conversations/${conversationId}`, file);
          rememberUpload(path, file);
          uploaded.push({ file, path });
        } catch {
          failed.push(file.name);
        }
      }
      if (!draft.text && !uploaded.length) throw new Error("Your files couldn't be uploaded. Try again.");
      const discard = () => removeOrgFiles(supabase, uploaded.map((u) => u.path));

      const { data: message, error } = await supabase
        .from("messages")
        .insert({
          id: draft.key,
          conversation_id: conversationId,
          organization_id: organizationId,
          body: draft.text || fileNames(uploaded.map((u) => u.file)),
          mentioned_user_ids: draft.mentioned,
        })
        .select("id, author_id, body, created_at")
        .single();
      if (error) {
        await discard();
        throw new Error("Your message wasn't sent. Try again.");
      }

      if (uploaded.length) {
        const { error: attachError } = await supabase.from("message_attachments").insert(
          uploaded.map(({ file, path }) => ({
            message_id: message.id,
            conversation_id: conversationId,
            organization_id: organizationId,
            storage_path: path,
            file_name: file.name,
            mime_type: file.type || null,
            size_bytes: file.size,
          })),
        );
        if (attachError) {
          await discard();
          // A message that was only files would be left empty: take it back.
          if (!draft.text) {
            await supabase.from("messages").update({ deleted_at: new Date().toISOString() }).eq("id", message.id);
            throw new Error("Your files couldn't be attached. Try again.");
          }
          failed.push(...uploaded.map((u) => u.file.name));
        } else {
          // Only messages are broadcast, not their files. Writing the message
          // again (unchanged) tells everyone reading to fetch the files now.
          await supabase.from("messages").update({ mentioned_user_ids: draft.mentioned }).eq("id", message.id);
        }
      }
      if (draft.mentioned.length) void flushEmails();
      return { message, failed };
    },
    onSuccess: async ({ message, failed }, draft) => {
      if (failed.length) toast.error(`Message sent, but these files failed: ${failed.join(", ")}`);
      if (!draft.files.length) insert({ ...message, message_attachments: [] });
      await refresh();
      setSending((list) => list.filter((d) => d.key !== draft.key));
    },
    onError: (e: Error, draft) => {
      toast.error(e.message);
      setSending((list) => list.filter((d) => d.key !== draft.key));
      // Give the text and files back so nothing is lost.
      composer.current?.restore(draft);
    },
  });

  const remove = useMutation({
    mutationFn: async (message: Message) => {
      // Files first: once a message is deleted its attachments are hidden anyway.
      const attachments = message.message_attachments;
      if (attachments.length) {
        const { data: removed } = await supabase
          .from("message_attachments")
          .delete()
          .in("id", attachments.map((a) => a.id))
          .select("storage_path");
        await removeOrgFiles(supabase, removed?.map((a) => a.storage_path) ?? []);
      }
      const { data: rows, error } = await supabase
        .from("messages")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", message.id)
        .select("id");
      if (error || !rows.length) throw new Error("You can't delete this message.");
    },
    onSuccess: (_result, message) => {
      patch((messages) => messages.filter((m) => m.id !== message.id));
      return refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = (draft: ComposerDraft) => {
    // The message appears at once and the box is free for the next one.
    const message: Sending = { ...draft, key: crypto.randomUUID() };
    setSending((list) => [...list, message]);
    atBottom.current = true;
    send.mutate(message);
  };

  const carriesFiles = (e: React.DragEvent) => canPost && e.dataTransfer.types.includes("Files");

  return (
    <div
      className={cn("relative flex min-h-0 flex-col gap-2", className)}
      onDragOver={(e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        setDragging(false);
        composer.current?.addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <ChatHeader
        {...header}
        title={chatName(info)}
        muted={muted}
        onDetails={() => setDetails("info")}
        onSearch={() => setDetails("search")}
      />
      {toolbar}
      <ChatDetails
        tab={details}
        onTab={setDetails}
        onJump={(id, createdAt) => void jumpTo(id, createdAt)}
        conversationId={conversationId}
        organizationId={organizationId}
        userId={userId}
        info={info}
        people={people}
      />
      {dragging ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-background/90">
          <UploadIcon className="size-8 text-primary" />
          <p className="text-sm font-medium">Drop files to attach them</p>
        </div>
      ) : null}
      <div
        ref={scroller}
        onScroll={(e) => {
          const list = e.currentTarget;
          atBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-lg border bg-muted/30 px-3 py-4 sm:px-4"
        aria-live="polite"
      >
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : isError && !data ? (
          <p className="text-sm text-destructive">Couldn&apos;t load messages. Retrying…</p>
        ) : !messages?.length && !waiting.length ? (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          <ul ref={content} className="flex flex-col">
            {data && data.length >= limit ? (
              <li className="pb-3 text-center">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isFetching}
                  onClick={() => {
                    atBottom.current = false;
                    setLimit((n) => n + PAGE);
                  }}
                >
                  {isFetching ? "Loading…" : "Load earlier messages"}
                </Button>
              </li>
            ) : null}
            {messages?.map((m, i) => {
              const mine = m.author_id === userId;
              const staff = Boolean(staffLabel) && !mine && !people.some((p) => p.userId === m.author_id);
              const name = staff ? staffLabel! : m.author?.full_name || m.author?.email || "Former member";
              const previous = messages[i - 1];
              const at = new Date(m.created_at);
              const newDay = !previous || new Date(previous.created_at).toDateString() !== at.toDateString();
              const follows =
                !newDay &&
                previous.author_id === m.author_id &&
                at.getTime() - new Date(previous.created_at).getTime() < GROUP_MS;
              return (
                <li
                  key={m.id}
                  id={`message-${m.id}`}
                  data-found={found === m.id || undefined}
                  className={cn("rounded-lg transition-colors", follows ? "mt-0.5" : "mt-3 first:mt-0", found === m.id && "bg-clay-soft")}
                >
                  {newDay ? (
                    <p className="mb-3 text-center text-xs text-muted-foreground">
                      <span className="rounded-full border bg-card px-2.5 py-0.5">{dayLabel(at)}</span>
                    </p>
                  ) : null}
                  <div className={cn("group flex items-end gap-2", mine && "justify-end")} data-mine={mine || undefined}>
                    {mine ? null : follows ? (
                      <span className="w-8 shrink-0" />
                    ) : (
                      <UserAvatar
                        name={name}
                        email={staff ? name : (m.author?.email ?? "?")}
                        path={staff ? null : m.author?.avatar_path}
                        className="self-start"
                      />
                    )}
                    {mine ? <DeleteButton disabled={remove.isPending} onConfirm={() => remove.mutate(m)} /> : null}
                    <div className={cn("flex max-w-[85%] min-w-0 flex-col sm:max-w-[78%]", mine ? "items-end" : "items-start")}>
                      {!mine && !follows ? <span className="mb-0.5 px-1 text-xs font-medium">{name}</span> : null}
                      <Bubble mine={mine}>
                        {m.message_attachments.length ? (
                          <div className="py-0.5">
                            <Attachments
                              variant="chat"
                              files={m.message_attachments.map((a) => ({
                                id: a.id,
                                path: a.storage_path,
                                name: a.file_name,
                                mime: a.mime_type,
                                size: a.size_bytes,
                              }))}
                            />
                          </div>
                        ) : null}
                        {onlyNames(m) ? null : <Markdown>{m.body}</Markdown>}
                        <div
                          className={cn(
                            "mt-0.5 flex items-center justify-end gap-1 text-[0.65rem] leading-tight",
                            mine ? "text-primary-foreground/70" : "text-muted-foreground",
                          )}
                        >
                          <time dateTime={m.created_at} title={`${dayLabel(at)} ${clock.format(at)}`}>
                            {clock.format(at)}
                          </time>
                          {mine ? (
                            <MessageStatus
                              createdAt={m.created_at}
                              receipts={receipts}
                              isGroup={info.kind !== "direct"}
                              names={names}
                              unnamed={staffLabel ?? "Someone"}
                            />
                          ) : null}
                        </div>
                      </Bubble>
                    </div>
                    {!mine && canModerate ? <DeleteButton disabled={remove.isPending} onConfirm={() => remove.mutate(m)} /> : null}
                  </div>
                </li>
              );
            })}
            {waiting.map((d) => (
              <li key={d.key} data-pending className="mt-1 flex justify-end">
                <div className="flex max-w-[85%] min-w-0 flex-col items-end opacity-70 sm:max-w-[78%]">
                  <Bubble mine>
                    {d.files.length ? (
                      <div className="py-0.5">
                        <Attachments
                          variant="chat"
                          files={d.files.map((f, i) => ({ id: `${d.key}-${i}`, name: f.name, size: f.size, mime: f.type, local: f }))}
                        />
                      </div>
                    ) : null}
                    {d.text ? <Markdown>{d.text}</Markdown> : null}
                    <span className="mt-0.5 flex justify-end text-primary-foreground/70">
                      <SendingMark />
                    </span>
                  </Bubble>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {canPost ? (
        <Composer ref={composer} placeholder={placeholder} people={people.filter((p) => p.userId !== userId)} onSend={submit} />
      ) : (
        <p className="shrink-0 text-sm text-muted-foreground">You&apos;re reading this conversation. Join it to post.</p>
      )}
    </div>
  );
}

function Bubble({ mine, children }: { mine: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "w-fit max-w-full min-w-0 rounded-2xl px-3 py-1.5 text-sm shadow-xs",
        mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border bg-card",
      )}
    >
      {children}
    </div>
  );
}

function DeleteButton({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label="Delete message"
      className="self-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-60"
      disabled={disabled}
      onClick={() => {
        if (window.confirm("Delete this message?")) onConfirm();
      }}
    >
      <Trash2Icon />
    </Button>
  );
}
