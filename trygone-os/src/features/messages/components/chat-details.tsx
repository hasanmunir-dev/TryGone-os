"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderKanbanIcon, HashIcon, LockIcon, ShieldIcon, UserIcon, UserPlusIcon, UsersIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Attachments } from "@/components/files/attachments";
import { fileKind } from "@/components/files/file-kind";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { Dropdown } from "@/components/forms/dropdown";
import { FormDialog } from "@/components/forms/form-dialog";
import { UserAvatar } from "@/components/shell/user-avatar";
import { createClient } from "@/lib/supabase/client";
import { addPeopleToConversation, leaveConversation } from "../actions";
import { refreshChatUnread } from "../chat-store";

/** What a thread needs to describe itself. */
export type ChatInfo = {
  orgSlug: string;
  title: string;
  kind: "direct" | "group" | "channel" | "project";
  projectKey?: string;
  isPrivate?: boolean;
  isMember: boolean;
  /** May rename, remove people and change roles. */
  canModerate: boolean;
  canAdd?: boolean;
  /** Clients get no links into the staff screens. */
  isExternal: boolean;
  /** People who could be added. */
  candidates?: { value: string; label: string }[];
};

export type ChatPerson = { userId: string; name: string; avatarPath?: string | null; isExternal?: boolean };
export type DetailsTab = "info" | "media" | "search";

const KIND = { direct: "Direct message", group: "Group", channel: "Channel", project: "Project discussion" };
const startedFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const clockFormat =new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ChatDetails({
  tab,
  onTab,
  onJump,
  ...props
}: {
  /** null: closed. */
  tab: DetailsTab | null;
  onTab: (tab: DetailsTab | null) => void;
  onJump: (messageId: string, createdAt: string) => void;
  conversationId: string;
  organizationId: string;
  userId: string;
  info: ChatInfo;
  /** For project discussions: the people on the project. */
  people: ChatPerson[];
}) {
  const { info } = props;
  const Icon =
    info.kind === "project" ? FolderKanbanIcon : info.kind === "channel" ? (info.isPrivate ? LockIcon : HashIcon) : info.kind === "direct" ? UserIcon : UsersIcon;

  return (
    <Sheet open={tab !== null} onOpenChange={(open) => !open && onTab(null)}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b pr-12">
          <SheetTitle className="flex items-center gap-2 truncate">
            <Icon className="size-4 shrink-0" /> <span className="truncate">{info.title}</span>
          </SheetTitle>
          <SheetDescription>
            {KIND[info.kind]}
            {info.kind === "channel" ? (info.isPrivate ? " · private" : " · public") : ""}
          </SheetDescription>
        </SheetHeader>
        {tab ? (
          <Tabs value={tab} onValueChange={(next) => onTab(next as DetailsTab)} className="min-h-0 flex-1 gap-0">
            <TabsList className="mx-4 mt-3 w-auto self-stretch">
              <TabsTrigger value="info">Details</TabsTrigger>
              <TabsTrigger value="media">Media and files</TabsTrigger>
              <TabsTrigger value="search">Search</TabsTrigger>
            </TabsList>
            <TabsContent value="info" className="min-h-0 space-y-6 overflow-y-auto p-4">
              <About {...props} />
              <NotificationChoice conversationId={props.conversationId} userId={props.userId} kind={info.kind} />
              <Members {...props} />
              <Actions {...props} />
            </TabsContent>
            <TabsContent value="media" className="min-h-0 overflow-y-auto p-4">
              <Shared conversationId={props.conversationId} />
            </TabsContent>
            <TabsContent value="search" className="flex min-h-0 flex-col gap-3 p-4">
              <Search conversationId={props.conversationId} people={props.people} onJump={onJump} />
            </TabsContent>
          </Tabs>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

type Props = {
  conversationId: string;
  organizationId: string;
  userId: string;
  info: ChatInfo;
  people: ChatPerson[];
};

const Heading = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-2 font-sans text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>
);

/** Name, topic and when it began. Moderators edit groups and channels. */
function About({ conversationId, info }: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<{ name: string; topic: string } | null>(null);
  const key = ["chat-about", conversationId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("conversations")
        .select("name, topic, created_at")
        .eq("id", conversationId)
        .single();
      if (error) throw error;
      return data;
    },
  });
  if (!data) return null;
  const editable = info.canModerate && (info.kind === "group" || info.kind === "channel");

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || draft.name.trim().length < 2) return void toast.error("Use at least 2 characters for the name.");
    startTransition(async () => {
      const { data: rows, error } = await createClient()
        .from("conversations")
        .update({ name: draft.name.trim(), topic: draft.topic.trim() || null })
        .eq("id", conversationId)
        .select("id");
      if (error || !rows.length) return void toast.error("Couldn't save. You may not be allowed to change this.");
      setDraft(null);
      toast.success("Saved");
      await queryClient.invalidateQueries({ queryKey: key });
      router.refresh();
    });
  }

  return (
    <section>
      <Heading>About</Heading>
      {draft ? (
        <form onSubmit={save} className="space-y-2">
          <Input aria-label="Name" maxLength={80} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <Input
            aria-label="Topic"
            placeholder="Topic"
            maxLength={250}
            value={draft.topic}
            onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-1">
          {info.kind === "group" || info.kind === "channel" ? (
            <p className="break-words">{data.topic || <span className="text-muted-foreground">No topic.</span>}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">Started {startedFormat.format(new Date(data.created_at))}</p>
          {editable ? (
            <Button size="xs" variant="outline" onClick={() => setDraft({ name: data.name ?? "", topic: data.topic ?? "" })}>
              Edit name and topic
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function NotificationChoice({ conversationId, userId, kind }: { conversationId: string; userId: string; kind: ChatInfo["kind"] }) {
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const key = ["chat-notifications", conversationId];
  const { data, isError } = useQuery({
    queryKey: key,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("conversation_states")
        .select("notify, muted_until")
        .eq("conversation_id", conversationId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      const until = data?.muted_until && Date.parse(data.muted_until) > Date.now() ? data.muted_until : null;
      return { notify: data?.notify ?? "all", until };
    },
  });

  function choose(choice: string) {
    if (choice === "until") return;
    const hours = choice === "8h" ? 8 : choice === "week" ? 24 * 7 : 0;
    startTransition(async () => {
      const { error } = await createClient().rpc("set_conversation_notifications", {
        p_conversation_id: conversationId,
        p_notify: choice === "off" ? "none" : choice === "mentions" ? "mentions" : "all",
        p_muted_until: hours ? new Date(Date.now() + hours * 3_600_000).toISOString() : undefined,
      });
      if (error) return void toast.error(error.code === "42501" ? error.message : "Couldn't save that choice.");
      await queryClient.invalidateQueries({ queryKey: key });
      refreshChatUnread();
    });
  }

  const value = !data ? "" : data.until ? "until" : data.notify === "none" ? "off" : data.notify;

  return (
    <section>
      <Heading>Notifications</Heading>
      {isError ? (
        <p className="text-sm text-muted-foreground">Muting needs the database migration 20261201000100.</p>
      ) : (
        <Dropdown
          aria-label="Notifications for this chat"
          className="w-full"
          value={value}
          disabled={pending || !data}
          onChange={choose}
          placeholder="Loading…"
          options={[
            { value: "all", label: "All messages" },
            ...(kind === "direct" ? [] : [{ value: "mentions", label: "Only when I'm mentioned" }]),
            ...(data?.until ? [{ value: "until", label: `Muted until ${clockFormat.format(new Date(data.until))}` }] : []),
            { value: "8h", label: "Mute for 8 hours" },
            { value: "week", label: "Mute for 1 week" },
            { value: "off", label: "Mute until I turn it back on" },
          ]}
        />
      )}
    </section>
  );
}

function Person({ person, note, href, children }: { person: ChatPerson & { email?: string }; note?: string; href?: string; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <UserAvatar name={person.name} email={person.email ?? person.name} path={person.avatarPath} />
      <div className="min-w-0 flex-1">
        {href ? (
          <Link href={href} className="block truncate font-medium hover:underline">
            {person.name}
          </Link>
        ) : (
          <span className="block truncate font-medium">{person.name}</span>
        )}
        {note ? <span className="block truncate text-xs text-muted-foreground">{note}</span> : null}
      </div>
      {children}
    </li>
  );
}

function Members({ conversationId, organizationId, userId, info, people }: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const fromProject = info.kind === "project";
  const key = ["chat-members", conversationId];
  const { data: members, isLoading } = useQuery({
    queryKey: key,
    enabled: !fromProject,
    staleTime: 0,
    queryFn: async () => {
      const supabase = createClient();
      const { data: rows, error } = await supabase
        .from("conversation_members")
        .select("user_id, role")
        .eq("conversation_id", conversationId)
        .order("joined_at");
      if (error) throw error;
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_path")
        .in("id", rows.map((r) => r.user_id));
      if (profileError) throw profileError;
      const byId = new Map(profiles.map((p) => [p.id, p]));
      return rows.map((r) => ({
        userId: r.user_id,
        role: r.role,
        name: byId.get(r.user_id)?.full_name || byId.get(r.user_id)?.email || "Former member",
        email: byId.get(r.user_id)?.email,
        avatarPath: byId.get(r.user_id)?.avatar_path,
      }));
    },
  });

  const link = (id: string, isExternal?: boolean) =>
    info.isExternal || isExternal ? undefined : `/o/${info.orgSlug}/people/${id}`;
  const you = (id: string) => (id === userId ? "You" : undefined);

  /** Direct writes under RLS: only moderators change roles or remove others. */
  const change = (work: () => PromiseLike<{ data: unknown[] | null; error: unknown }>) =>
    startTransition(async () => {
      const { data, error } = await work();
      if (error || !data?.length) return void toast.error("You can't change that.");
      await queryClient.invalidateQueries({ queryKey: key });
      router.refresh();
    });

  if (fromProject) {
    return (
      <section>
        <Heading>People ({people.length})</Heading>
        <ul>
          {people.map((p) => (
            <Person key={p.userId} person={p} href={link(p.userId, p.isExternal)} note={you(p.userId) ?? (p.isExternal && !info.isExternal ? "Client" : undefined)} />
          ))}
        </ul>
      </section>
    );
  }

  const here = new Set(members?.map((m) => m.userId));
  const candidates = (info.candidates ?? []).filter((c) => !here.has(c.value));

  return (
    <section>
      <div className="flex items-start justify-between gap-2">
        <Heading>Members{members ? ` (${members.length})` : ""}</Heading>
        {info.canAdd && members && candidates.length ? (
          <FormDialog
            label="Add people"
            size="xs"
            variant="outline"
            icon={<UserPlusIcon />}
            title="Add people"
            description="They can read the earlier messages."
            fields={[{ name: "userIds", label: "People", type: "checklist", options: candidates }]}
            action={async (values) => {
              const result = await addPeopleToConversation({ organizationId, conversationId }, values);
              if (result.ok) await queryClient.invalidateQueries({ queryKey: key });
              return result;
            }}
            submitLabel="Add"
          />
        ) : null}
      </div>
      {isLoading ? <p className="text-muted-foreground">Loading…</p> : null}
      <ul>
        {members?.map((m) => {
          const manage = info.canModerate && info.kind !== "direct" && m.userId !== userId && m.role !== "owner";
          const role = m.role === "owner" ? "Owner" : m.role === "admin" ? "Admin" : undefined;
          return (
            <Person key={m.userId} person={m} href={link(m.userId)} note={[you(m.userId), info.kind === "direct" ? m.email : role].filter(Boolean).join(" · ")}>
              {manage ? (
                <>
                  <Button
                    size="icon-xs"
                    variant={m.role === "admin" ? "secondary" : "ghost"}
                    disabled={pending}
                    aria-label={m.role === "admin" ? `Remove ${m.name} as admin` : `Make ${m.name} an admin`}
                    title={m.role === "admin" ? "Remove as admin" : "Make admin"}
                    onClick={() =>
                      change(() =>
                        createClient()
                          .from("conversation_members")
                          .update({ role: m.role === "admin" ? "member" : "admin" })
                          .eq("conversation_id", conversationId)
                          .eq("user_id", m.userId)
                          .select("user_id"),
                      )
                    }
                  >
                    <ShieldIcon />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    disabled={pending}
                    aria-label={`Remove ${m.name}`}
                    title="Remove"
                    onClick={() => {
                      if (!window.confirm(`Remove ${m.name} from this conversation?`)) return;
                      change(() =>
                        createClient()
                          .from("conversation_members")
                          .delete()
                          .eq("conversation_id", conversationId)
                          .eq("user_id", m.userId)
                          .select("user_id"),
                      );
                    }}
                  >
                    <XIcon />
                  </Button>
                </>
              ) : null}
            </Person>
          );
        })}
      </ul>
    </section>
  );
}

function Actions({ conversationId, info }: Props) {
  const base = `/o/${info.orgSlug}`;
  if (info.kind === "project") {
    return (
      <section className="flex flex-wrap gap-2">
        <Link href={`${base}/projects/${info.projectKey}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
          Open project
        </Link>
        {info.isExternal ? null : (
          <Link href={`${base}/projects/${info.projectKey}/access`} className={buttonVariants({ size: "sm", variant: "ghost" })}>
            Project people
          </Link>
        )}
      </section>
    );
  }
  if (!info.isMember || info.kind === "direct") return null;
  return (
    <section>
      <ConfirmButton
        size="sm"
        variant="outline"
        title="Leave this conversation?"
        description={info.isPrivate || info.kind === "group" ? "Someone has to add you again to come back." : "You can join again later."}
        confirmLabel="Leave"
        // A public channel stays readable; anything else is gone once you leave.
        redirectTo={info.kind === "channel" && !info.isPrivate ? undefined : `${base}/messages`}
        action={leaveConversation.bind(null, { orgSlug: info.orgSlug, conversationId })}
      >
        Leave {info.kind}
      </ConfirmButton>
    </section>
  );
}

const URL_PATTERN = /https?:\/\/[^\s<>()[\]"'`]+/g;

/** Everything sent here: pictures and videos, other files, and links. */
function Shared({ conversationId }: { conversationId: string }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["chat-shared", conversationId],
    staleTime: 0,
    queryFn: async () => {
      const supabase = createClient();
      const [files, links] = await Promise.all([
        supabase
          .from("message_attachments")
          .select("id, storage_path, file_name, mime_type, size_bytes")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: false })
          .limit(200),
        supabase
          .from("messages")
          .select("id, body, created_at")
          .eq("conversation_id", conversationId)
          .is("deleted_at", null)
          .ilike("body", "%http%")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      if (files.error) throw files.error;
      if (links.error) throw links.error;
      return {
        files: files.data.map((a) => ({ id: a.id, path: a.storage_path, name: a.file_name, mime: a.mime_type, size: a.size_bytes })),
        links: [...new Set(links.data.flatMap((m) => (m.body.match(URL_PATTERN) ?? []).map((url) => url.replace(/[.,;:!?*_~]+$/, ""))))],
      };
    },
  });
  if (isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (isError || !data) return <p className="text-destructive">Couldn&apos;t load the files.</p>;
  const isMedia = (f: (typeof data.files)[number]) => ["image", "video"].includes(fileKind(f.name, f.mime));
  const media = data.files.filter(isMedia);
  const others = data.files.filter((f) => !isMedia(f));

  return (
    <div className="space-y-6">
      {(
        [
          ["Pictures and videos", media],
          ["Files", others],
        ] as const
      ).map(([title, files]) => (
        <section key={title}>
          <Heading>
            {title} ({files.length})
          </Heading>
          {files.length ? <Attachments variant="grid" files={files} /> : <p className="text-muted-foreground">None yet.</p>}
        </section>
      ))}
      <section>
        <Heading>Links ({data.links.length})</Heading>
        {data.links.length ? (
          <ul className="space-y-1">
            {data.links.map((url) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-primary underline-offset-4 hover:underline">
                  {url}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">None yet.</p>
        )}
      </section>
    </div>
  );
}

function Search({
  conversationId,
  people,
  onJump,
}: {
  conversationId: string;
  people: ChatPerson[];
  onJump: (messageId: string, createdAt: string) => void;
}) {
  const [text, setText] = useState("");
  const wanted = text.trim();
  const { data, isFetching, isError } = useQuery({
    queryKey: ["chat-search", conversationId, wanted],
    enabled: wanted.length >= 2,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("messages")
        .select("id, author_id, body, created_at")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null)
        .is("parent_id", null)
        // % and _ are searched for as written.
        .ilike("body", `%${wanted.replace(/[\\%_]/g, "\\$&")}%`)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });
  const names = new Map(people.map((p) => [p.userId, p.name]));

  return (
    <>
      <Input autoFocus type="search" aria-label="Search this chat" placeholder="Search this chat" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="min-h-0 overflow-y-auto">
        {wanted.length < 2 ? (
          <p className="text-muted-foreground">Type at least two characters.</p>
        ) : isError ? (
          <p className="text-destructive">Search didn&apos;t work. Try again.</p>
        ) : !data ? (
          <p className="text-muted-foreground">{isFetching ? "Searching…" : null}</p>
        ) : !data.length ? (
          <p className="text-muted-foreground">Nothing found.</p>
        ) : (
          <ul className="divide-y">
            {data.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => onJump(m.id, m.created_at)} className="block w-full rounded-md px-1 py-2 text-left hover:bg-muted">
                  <span className="flex justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{(m.author_id && names.get(m.author_id)) || ""}</span>
                    <span className="shrink-0">{clockFormat.format(new Date(m.created_at))}</span>
                  </span>
                  <span className="line-clamp-2 break-words">{m.body}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
