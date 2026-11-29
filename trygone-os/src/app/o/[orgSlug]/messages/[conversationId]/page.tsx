import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftIcon, UserPlusIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionButton } from "@/components/forms/action-button";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { getDirectory, getNames } from "@/features/members/directory";
import { addPeopleToConversation, joinChannel, leaveConversation } from "@/features/messages/actions";
import { MessageThread } from "@/features/messages/components/message-thread";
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
    const tab = conversation.isInternal ? "team" : "client";
    redirect(`/o/${org.slug}/projects/${conversation.projectKey}/discussion?tab=${tab}`);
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
  const candidates = directory
    .filter((p) => !memberIds.includes(p.userId) && !p.isExternal)
    .map((p) => ({ value: p.userId, label: p.name }));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link href={`/o/${org.slug}/messages`} className="md:hidden" aria-label="All conversations">
          <ArrowLeftIcon className="size-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-serif text-2xl">
            {kind === "channel" ? "# " : ""}
            {conversation.title}
          </h1>
          <p className="truncate text-xs text-muted-foreground">
            {memberIds.length} {memberIds.length === 1 ? "member" : "members"}
            {members.length ? `: ${members.map((m) => m.name).join(", ")}` : ""}
          </p>
        </div>
        {canJoin ? (
          <ActionButton size="sm" action={joinChannel.bind(null, { organizationId: org.id, conversationId })}>
            Join channel
          </ActionButton>
        ) : null}
        {canAdd && candidates.length ? (
          <FormDialog
            label="Add people"
            size="sm"
            variant="outline"
            icon={<UserPlusIcon />}
            title="Add people"
            description="They can read the earlier messages."
            fields={[{ name: "userIds", label: "People", type: "checklist", options: candidates }]}
            action={addPeopleToConversation.bind(null, { organizationId: org.id, conversationId })}
            submitLabel="Add"
          />
        ) : null}
        {isMember && kind !== "direct" ? (
          <ConfirmButton
            size="sm"
            variant="ghost"
            title="Leave this conversation?"
            description={isPrivate ? "Someone has to add you again to come back." : "You can join again later."}
            confirmLabel="Leave"
            // A public channel stays readable; anything else is gone once you leave.
            redirectTo={kind === "channel" && !isPrivate ? undefined : `/o/${org.slug}/messages`}
            action={leaveConversation.bind(null, { orgSlug: org.slug, conversationId })}
          >
            Leave
          </ConfirmButton>
        ) : null}
      </div>
      <MessageThread
        key={conversationId}
        conversationId={conversationId}
        organizationId={org.id}
        userId={user.id}
        canPost={isMember}
        canModerate={moderator}
        people={members}
        className="flex-1"
      />
    </div>
  );
}
