"use client";

import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PaperclipIcon, SendIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FileChip } from "@/components/files/file-chip";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { UserAvatar } from "@/components/shell/user-avatar";
import { createClient } from "@/lib/supabase/client";
import { flushEmails } from "@/features/email/actions";
import { removeOrgFiles, uploadOrgFile } from "@/lib/files";
import { changedRecord, changedTable, useTopics } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";

type Props = {
  conversationId: string;
  organizationId: string;
  userId: string;
  /** Members post; others only read. */
  canPost: boolean;
  /** Moderators may delete other people's messages. */
  canModerate?: boolean;
  /** People who can be notified with a mention. */
  people?: { userId: string; name: string }[];
  placeholder?: string;
  /**
   * For clients: authors who aren't in `people` (the staff) are shown under
   * this name instead of their own.
   */
  staffLabel?: string;
  /** Sizing: the thread fills the height it is given. */
  className?: string;
};

type Message = {
  id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  message_attachments: { id: string; storage_path: string; file_name: string; size_bytes: number | null }[];
  author?: { full_name: string | null; email: string };
};
/** A message on its way. `key` becomes its id, so it is never shown twice. */
type Draft = { key: string; text: string; files: File[]; mentioned: string[] };

const noopSubscribe = () => () => {};
const PAGE = 100;
/** Messages from one person this close together share a name and avatar. */
const GROUP_MS = 5 * 60_000;

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const calendar = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
function dayLabel(date: Date) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : calendar.format(date);
}

/** Mounts on the client only (see NotificationsBell for why). */
export function MessageThread(props: Props) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return mounted ? (
    <LiveThread {...props} />
  ) : (
    <div className={cn("text-sm text-muted-foreground", props.className)}>Loading…</div>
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
  className,
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(PAGE);
  // Invalidating ["thread", id] also covers every page size.
  const queryKey = useMemo(() => ["thread", conversationId], [conversationId]);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mentioned, setMentioned] = useState<string[]>([]);
  const [sending, setSending] = useState<Draft[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: [...queryKey, limit],
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Message[]> => {
      const { data: messages, error } = await supabase
        .from("messages")
        .select("id, author_id, body, created_at, message_attachments(id, storage_path, file_name, size_bytes)")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null)
        .is("parent_id", null)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      const ids = [...new Set(messages.map((m) => m.author_id).filter((id) => id !== null))];
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ids);
      if (profileError) throw profileError;
      const authors = new Map(profiles.map((p) => [p.id, p]));
      return messages.reverse().map((m) => ({ ...m, author: m.author_id ? authors.get(m.author_id) : undefined }));
    },
  });

  /** Change every loaded page of this thread without waiting for a fetch. */
  const patch = (change: (messages: Message[]) => Message[]) =>
    queryClient.setQueriesData<Message[]>({ queryKey }, (messages) => messages && change(messages));
  const insert = (message: Message) =>
    patch((messages) =>
      messages.some((m) => m.id === message.id)
        ? messages
        : [...messages, message].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    );

  useTopics([`conversation:${conversationId}`], (_topic, event) => {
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
    void queryClient.invalidateQueries({ queryKey });
  });

  const waiting = sending.filter((d) => !data?.some((m) => m.id === d.key));
  const last = data?.at(-1);
  const lastId = last?.id;
  const lastAt = last?.created_at;

  // Follow new messages, unless the person has scrolled up to read older ones.
  // Only the list scrolls, never the page.
  useLayoutEffect(() => {
    const list = scroller.current;
    if (list && atBottom.current) list.scrollTop = list.scrollHeight;
  }, [lastId, waiting.length, isLoading]);

  // Move the read cursor (a no-op for conversations without a member row, like
  // project discussions).
  useLayoutEffect(() => {
    if (!lastId || !lastAt) return;
    void supabase
      .from("conversation_members")
      .update({ last_read_at: lastAt, last_read_message_id: lastId })
      .eq("conversation_id", conversationId)
      .eq("user_id", userId)
      .then();
  }, [supabase, conversationId, userId, lastId, lastAt]);

  const send = useMutation({
    mutationFn: async (draft: Draft) => {
      const { data: message, error } = await supabase
        .from("messages")
        .insert({
          id: draft.key,
          conversation_id: conversationId,
          organization_id: organizationId,
          body: draft.text || draft.files.map((f) => f.name).join(", ").slice(0, 500),
          mentioned_user_ids: draft.mentioned,
        })
        .select("id, author_id, body, created_at")
        .single();
      if (error) throw new Error("Your message wasn't sent. Try again.");

      const failed: string[] = [];
      for (const file of draft.files) {
        try {
          const path = await uploadOrgFile(supabase, `${organizationId}/conversations/${conversationId}`, file);
          const { error: attachError } = await supabase.from("message_attachments").insert({
            message_id: message.id,
            conversation_id: conversationId,
            organization_id: organizationId,
            storage_path: path,
            file_name: file.name,
            mime_type: file.type || null,
            size_bytes: file.size,
          });
          if (attachError) {
            await removeOrgFiles(supabase, [path]);
            failed.push(file.name);
          }
        } catch {
          failed.push(file.name);
        }
      }
      if (draft.mentioned.length) void flushEmails();
      return { message, failed };
    },
    onSuccess: async ({ message, failed }, draft) => {
      if (failed.length) toast.error(`Message sent, but these files failed: ${failed.join(", ")}`);
      if (!draft.files.length) insert({ ...message, message_attachments: [] });
      await queryClient.invalidateQueries({ queryKey });
      setSending((list) => list.filter((d) => d.key !== draft.key));
    },
    onError: (e: Error, draft) => {
      toast.error(e.message);
      setSending((list) => list.filter((d) => d.key !== draft.key));
      // Give the text back so nothing is lost.
      setBody((now) => now || draft.text);
      setFiles((now) => (now.length ? now : draft.files));
      setMentioned((now) => (now.length ? now : draft.mentioned));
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
      return queryClient.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = () => {
    const text = body.trim();
    if (!text && !files.length) return;
    // The message appears at once and the box is free for the next one.
    const draft: Draft = { key: crypto.randomUUID(), text, files, mentioned };
    setSending((list) => [...list, draft]);
    setBody("");
    setFiles([]);
    setMentioned([]);
    atBottom.current = true;
    send.mutate(draft);
  };

  return (
    <div className={cn("flex min-h-0 flex-col gap-3", className)}>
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
        ) : !data?.length && !waiting.length ? (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          <ul className="flex flex-col">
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
            {data?.map((m, i) => {
              const mine = m.author_id === userId;
              const staff = Boolean(staffLabel) && !mine && !people.some((p) => p.userId === m.author_id);
              const name = staff ? staffLabel! : m.author?.full_name || m.author?.email || "Former member";
              const previous = data[i - 1];
              const at = new Date(m.created_at);
              const newDay = !previous || new Date(previous.created_at).toDateString() !== at.toDateString();
              const follows =
                !newDay &&
                previous.author_id === m.author_id &&
                at.getTime() - new Date(previous.created_at).getTime() < GROUP_MS;
              return (
                <li key={m.id} className={follows ? "mt-0.5" : "mt-3 first:mt-0"}>
                  {newDay ? (
                    <p className="mb-3 text-center text-xs text-muted-foreground">
                      <span className="rounded-full border bg-card px-2.5 py-0.5">{dayLabel(at)}</span>
                    </p>
                  ) : null}
                  <div className={cn("group flex items-end gap-2", mine && "justify-end")} data-mine={mine || undefined}>
                    {mine ? null : follows ? (
                      <span className="w-8 shrink-0" />
                    ) : (
                      <UserAvatar name={name} email={staff ? name : (m.author?.email ?? "?")} className="self-start" />
                    )}
                    {mine ? <DeleteButton disabled={remove.isPending} onConfirm={() => remove.mutate(m)} /> : null}
                    <div className={cn("flex max-w-[78%] min-w-0 flex-col", mine ? "items-end" : "items-start")}>
                      {!mine && !follows ? <span className="mb-0.5 px-1 text-xs font-medium">{name}</span> : null}
                      <Bubble mine={mine}>
                        <p className="break-words whitespace-pre-wrap">{m.body}</p>
                        {m.message_attachments.length ? (
                          <div className="mt-1.5 flex flex-wrap gap-2 text-foreground">
                            {m.message_attachments.map((a) => (
                              <FileChip key={a.id} file={a} />
                            ))}
                          </div>
                        ) : null}
                        <time
                          dateTime={m.created_at}
                          title={`${dayLabel(at)} ${clock.format(at)}`}
                          className={cn(
                            "mt-0.5 block text-right text-[0.65rem] leading-tight",
                            mine ? "text-primary-foreground/70" : "text-muted-foreground",
                          )}
                        >
                          {clock.format(at)}
                        </time>
                      </Bubble>
                    </div>
                    {!mine && canModerate ? <DeleteButton disabled={remove.isPending} onConfirm={() => remove.mutate(m)} /> : null}
                  </div>
                </li>
              );
            })}
            {waiting.map((d) => (
              <li key={d.key} data-pending className="mt-1 flex justify-end">
                <div className="flex max-w-[78%] flex-col items-end opacity-70">
                  <Bubble mine>
                    <p className="break-words whitespace-pre-wrap">{d.text || d.files.map((f) => f.name).join(", ")}</p>
                    <span className="mt-0.5 block text-right text-[0.65rem] leading-tight text-primary-foreground/70">
                      Sending…
                    </span>
                  </Bubble>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {canPost ? (
        <form
          className="shrink-0 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {files.length || mentioned.length ? (
            <div className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <Button
                  key={`${f.name}-${i}`}
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => setFiles((list) => list.filter((_, j) => j !== i))}
                >
                  <PaperclipIcon /> {f.name} <XIcon />
                </Button>
              ))}
              {mentioned.map((id) => (
                <Button
                  key={id}
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => setMentioned((ids) => ids.filter((x) => x !== id))}
                >
                  @{people.find((p) => p.userId === id)?.name} <XIcon />
                </Button>
              ))}
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            <input
              ref={fileInput}
              type="file"
              multiple
              className="sr-only"
              aria-label="Attach files"
              onChange={(e) => {
                const chosen = Array.from(e.target.files ?? []);
                setFiles((list) => [...list, ...chosen].slice(0, 10));
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" size="icon" aria-label="Attach files" onClick={() => fileInput.current?.click()}>
              <PaperclipIcon />
            </Button>
            <Textarea
              aria-label="Message"
              placeholder={`${placeholder} (Enter sends, Shift+Enter adds a line)`}
              className="max-h-40 min-h-10"
              maxLength={20000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <Button type="submit" disabled={!body.trim() && !files.length}>
              <SendIcon data-icon="inline-start" /> Send
            </Button>
          </div>
          {people.length ? (
            <Dropdown
              aria-label="Notify someone"
              className="w-52"
              value=""
              placeholder="Notify someone…"
              onChange={(id) => setMentioned((ids) => [...new Set([...ids, id])])}
              options={people.filter((p) => p.userId !== userId).map((p) => ({ value: p.userId, label: p.name }))}
            />
          ) : null}
        </form>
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
        "w-fit max-w-full rounded-2xl px-3 py-1.5 text-sm shadow-xs",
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
