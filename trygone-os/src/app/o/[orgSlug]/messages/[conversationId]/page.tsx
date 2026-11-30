import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftIcon, FolderKanbanIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionButton } from "@/components/forms/action-button";
import { getDirectory, getNames } from "@/features/members/directory";
import { joinChannel } from "@/features/messages/actions";
import { MessageThread } from "@/features/messages/components/message-thread";
import { ProjectDiscussion } from "@/features/messages/components/project-discussion";
import { getConversations } from "@/features/messages/queries";
import { getCurrentUser, getOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Conversation" };

type Props = PageProps<"/o/[orgSlug]/messages/[conversationId]">;

export default function ConversationPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-128 w-full" />}>
      <Conversation params={params} />
    </Suspense>
  );
}

/** On a phone the list and the chat are separate screens. */
function Back({ href }: { href: string }) {
  return (
    <Link href={href} className="md:hidden" aria-label="All conversations">
      <ArrowLeftIcon className="size-4" />
    </Link>
  );
}

async function Conversation({ params }: Pick<Props, "params">) {
  const { orgSlug, conversationId } = await params;
  const org = await getOrganization(orgSlug);
  const [conversations, user, directory] = await Promise.all([
    getConversations(org),
    getCurrentUser(),
    getDirectory(org.id),
  ]);
  const conversation = conversations.find((c) => c.id === conversationId);
  if (!conversation) notFound();
  if (conversation.projectKey) {
    // A project's chat is read and written here too, without leaving Messages.
    const base = `/o/${org.slug}/messages`;
    const href = (internal: boolean) => {
      const thread = conversations.find((c) => c.projectKey === conversation.projectKey && c.isInternal === internal);
      return thread ? `${base}/${thread.id}` : base;
    };
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <ProjectDiscussion
          orgSlug={org.slug}
          projectKey={conversation.projectKey}
          internal={conversation.isInternal}
          tabs={{ team: href(true), client: href(false) }}
          header={{
            subtitle: `Project discussion · ${conversation.projectKey}`,
            leading: <Back href={base} />,
            actions: (
              <Link
                href={`/o/${org.slug}/projects/${conversation.projectKey}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <FolderKanbanIcon data-icon="inline-start" /> Open project
              </Link>
            ),
          }}
        />
      </div>
    );
  }
  if (org.isExternal) notFound(); // clients only use project discussions

  const { kind, isMember, isPrivate, memberIds } = conversation;
  const moderator =
    conversation.myRole === "owner" ||
    conversation.myRole === "admin" ||
    (kind === "channel" && can(org, "channels.manage"));
  const canJoin = kind === "channel" && !isPrivate && !isMember && !org.isExternal && Boolean(org.membershipId);
  const canAdd = !org.isExternal && kind !== "direct" && (moderator || (kind === "group" && isMember));
  const names = await getNames(memberIds);
  const members = memberIds.map((userId) => ({ userId, name: names.get(userId) ?? "Former member" }));
  // The details panel leaves out whoever is already here.
  const candidates = directory.filter((p) => !p.isExternal).map((p) => ({ value: p.userId, label: p.name }));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <MessageThread
        key={conversationId}
        header={{
          subtitle: `${memberIds.length} ${memberIds.length === 1 ? "member" : "members"}${
            members.length ? `: ${members.map((m) => m.name).join(", ")}` : ""
          }`,
          leading: <Back href={`/o/${org.slug}/messages`} />,
          actions: canJoin ? (
            <ActionButton size="sm" action={joinChannel.bind(null, { organizationId: org.id, conversationId })}>
              Join channel
            </ActionButton>
          ) : null,
        }}
        conversationId={conversationId}
        organizationId={org.id}
        userId={user.id}
        canPost={isMember}
        canModerate={moderator}
        people={members}
        info={{
          orgSlug: org.slug,
          title: conversation.title,
          kind,
          isPrivate,
          isMember,
          canModerate: moderator,
          canAdd,
          isExternal: false,
          candidates,
        }}
        className="flex-1"
      />
    </div>
  );
}
