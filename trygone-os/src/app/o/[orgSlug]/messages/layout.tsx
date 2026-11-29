import { Suspense, type ReactNode } from "react";
import { HashIcon, MessageSquarePlusIcon, UsersIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoRefresh } from "@/components/auto-refresh";
import { FormDialog } from "@/components/forms/form-dialog";
import { getDirectory } from "@/features/members/directory";
import { createChannel, createGroup, startDirectMessage } from "@/features/messages/actions";
import { ConversationLinks, MessagesFrame } from "@/features/messages/components/conversation-nav";
import { getConversations } from "@/features/messages/queries";
import { getCurrentUser, getOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";

export default function MessagesLayout({ children, params }: LayoutProps<"/o/[orgSlug]/messages">) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-128 w-full max-w-6xl" />}>
      <Messages params={params}>{children}</Messages>
    </Suspense>
  );
}

async function Messages({ params, children }: { params: Promise<{ orgSlug: string }>; children: ReactNode }) {
  const { orgSlug } = await params;
  const org = await getOrganization(orgSlug);
  // Only internal members with a membership can start conversations.
  const canStart = !org.isExternal && Boolean(org.membershipId);
  const [conversations, user, directory] = await Promise.all([
    getConversations(org),
    getCurrentUser(),
    canStart ? getDirectory(org.id) : [],
  ]);
  const base = `/o/${org.slug}`;
  // Clients are reached through their project's discussion, not direct messages.
  const people = directory
    .filter((p) => p.userId !== user.id && !p.isExternal)
    .map((p) => ({ value: p.userId, label: p.name }));
  const mine = conversations.filter((c) => c.isMember && !c.projectKey);

  const list = (
    <>
      <div className="flex flex-wrap gap-2">
        {canStart && people.length ? (
          <>
            <FormDialog
              label="Message"
              size="sm"
              icon={<MessageSquarePlusIcon />}
              title="New direct message"
              fields={[{ name: "userId", label: "Person", type: "select", options: people }]}
              action={startDirectMessage.bind(null, { orgSlug: org.slug })}
              submitLabel="Open conversation"
              navigate
            />
            <FormDialog
              label="Group"
              size="sm"
              variant="outline"
              icon={<UsersIcon />}
              title="New group"
              fields={[
                { name: "name", label: "Group name", required: true, maxLength: 80 },
                { name: "userIds", label: "People", type: "checklist", options: people },
              ]}
              action={createGroup.bind(null, { orgSlug: org.slug })}
              submitLabel="Create group"
              navigate
            />
          </>
        ) : null}
        {!org.isExternal && can(org, "channels.create") ? (
          <FormDialog
            label="Channel"
            size="sm"
            variant="outline"
            icon={<HashIcon />}
            title="New channel"
            fields={[
              { name: "name", label: "Name", required: true, maxLength: 80, placeholder: "announcements" },
              { name: "topic", label: "Topic (optional)", maxLength: 250 },
              { name: "isPrivate", label: "Private: only people who are added", type: "checkbox" },
            ]}
            action={createChannel.bind(null, { orgSlug: org.slug })}
            submitLabel="Create channel"
            navigate
          />
        ) : null}
      </div>
      <ConversationLinks orgBase={base} title="Channels" items={mine.filter((c) => c.kind === "channel")} />
      <ConversationLinks
        orgBase={base}
        title="Direct messages and groups"
        items={mine.filter((c) => c.kind !== "channel")}
        empty={org.isExternal ? undefined : "No conversations yet."}
      />
      <ConversationLinks orgBase={base} title="Projects" items={conversations.filter((c) => c.projectKey)} />
      <ConversationLinks
        orgBase={base}
        title="Channels you can join"
        items={conversations.filter((c) => c.kind === "channel" && !c.isMember && !c.isPrivate)}
      />
    </>
  );

  return (
    <MessagesFrame base={`${base}/messages`} list={list}>
      <AutoRefresh seconds={20} />
      {children}
    </MessagesFrame>
  );
}
