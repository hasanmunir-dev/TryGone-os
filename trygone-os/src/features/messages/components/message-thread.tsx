"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import { formatDateTime } from "@/lib/format";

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
};

const noopSubscribe = () => () => {};
const PAGE = 100;

/** Mounts on the client only (see NotificationsBell for why). */
export function MessageThread(props: Props) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return mounted ? <LiveThread {...props} /> : <p className="text-sm text-muted-foreground">Loading…</p>;
}

/**
 * One conversation. Reads and writes go straight to Supabase under RLS; new
 * messages arrive over the private Realtime topic conversation:{id}, with
 * polling as a fallback.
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
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(PAGE);
  // Invalidating ["thread", id] also covers every page size.
  const queryKey = useMemo(() => ["thread", conversationId], [conversationId]);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mentioned, setMentioned] = useState<string[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: [...queryKey, limit],
    placeholderData: keepPreviousData,
    refetchInterval: 8000,
    queryFn: async () => {
      const { data: messages, error } = await supabase
        .from("messages")
        .select("id, author_id, body, created_at, edited_at, message_attachments(id, storage_path, file_name, size_bytes)")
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

  useEffect(() => {
    let cancelled = false;
    const channel = supabase.channel(`conversation:${conversationId}`, { config: { private: true } });
    const refresh = () => queryClient.invalidateQueries({ queryKey });
    (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel
        .on("broadcast", { event: "INSERT" }, refresh)
        .on("broadcast", { event: "UPDATE" }, refresh)
        .on("broadcast", { event: "DELETE" }, refresh)
        .subscribe();
    })();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [supabase, conversationId, queryClient, queryKey]);

  // Scroll to the newest message and move the read cursor (a no-op for
  // conversations without a member row, like project discussions).
  const last = data?.at(-1);
  const lastId = last?.id;
  const lastAt = last?.created_at;
  useEffect(() => {
    if (!lastId || !lastAt) return;
    end.current?.scrollIntoView({ block: "nearest" });
    void supabase
      .from("conversation_members")
      .update({ last_read_at: lastAt, last_read_message_id: lastId })
      .eq("conversation_id", conversationId)
      .eq("user_id", userId)
      .then();
  }, [supabase, conversationId, userId, lastId, lastAt]);

  const send = useMutation({
    mutationFn: async (input: { text: string; files: File[]; mentioned: string[] }) => {
      const { data: message, error } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          organization_id: organizationId,
          body: input.text || input.files.map((f) => f.name).join(", ").slice(0, 500),
          mentioned_user_ids: input.mentioned,
        })
        .select("id")
        .single();
      if (error) throw new Error("Your message wasn't sent. Try again.");

      const failed: string[] = [];
      for (const file of input.files) {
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
      if (input.mentioned.length) void flushEmails();
      return failed;
    },
    onSuccess: (failed, sent) => {
      setBody((current) => (current.trim() === sent.text ? "" : current));
      setFiles((current) => current.filter((f) => !sent.files.includes(f)));
      setMentioned((current) => current.filter((id) => !sent.mentioned.includes(id)));
      if (failed.length) toast.error(`Message sent, but these files failed: ${failed.join(", ")}`);
      return queryClient.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (message: NonNullable<typeof data>[number]) => {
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = () => {
    const text = body.trim();
    if ((text || files.length) && !send.isPending) send.mutate({ text, files, mentioned });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="h-[min(58vh,40rem)] overflow-y-auto rounded-lg border bg-card p-4" aria-live="polite">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : isError ? (
          <p className="text-sm text-destructive">Couldn&apos;t load messages. Retrying…</p>
        ) : !data?.length ? (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          <ul className="space-y-4">
            {data.length >= limit ? (
              <li className="text-center">
                <Button variant="outline" size="sm" disabled={isFetching} onClick={() => setLimit((n) => n + PAGE)}>
                  {isFetching ? "Loading…" : "Load earlier messages"}
                </Button>
              </li>
            ) : null}
            {data.map((m) => {
              const mine = m.author_id === userId;
              const staff = Boolean(staffLabel) && !mine && !people.some((p) => p.userId === m.author_id);
              const name = staff ? staffLabel! : m.author?.full_name || m.author?.email || "Former member";
              return (
                <li key={m.id} className="group flex gap-3">
                  <UserAvatar name={name} email={staff ? name : (m.author?.email ?? "?")} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-medium">{mine ? "You" : name}</span>{" "}
                      <span className="text-xs text-muted-foreground">{formatDateTime(m.created_at)}</span>
                    </p>
                    <p className="text-sm break-words whitespace-pre-wrap">{m.body}</p>
                    {m.message_attachments.length ? (
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {m.message_attachments.map((a) => (
                          <FileChip key={a.id} file={a} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                  {mine || canModerate ? (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Delete message"
                      className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      disabled={remove.isPending}
                      onClick={() => {
                        if (window.confirm("Delete this message?")) remove.mutate(m);
                      }}
                    >
                      <Trash2Icon />
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <div ref={end} />
      </div>

      {canPost ? (
        <form
          className="space-y-2"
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
              className="min-h-10"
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
            <Button type="submit" disabled={send.isPending || (!body.trim() && !files.length)}>
              <SendIcon data-icon="inline-start" /> {send.isPending ? "Sending…" : "Send"}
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
        <p className="text-sm text-muted-foreground">You&apos;re reading this conversation. Join it to post.</p>
      )}
    </div>
  );
}
