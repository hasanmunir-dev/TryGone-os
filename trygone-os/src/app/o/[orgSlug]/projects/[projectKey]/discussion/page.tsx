import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EyeIcon, LockIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { MessageThread } from "@/features/messages/components/message-thread";
import { getProject, getProjectPeople, getProjectThread } from "@/features/projects/queries";
import { getCurrentUser } from "@/lib/auth/dal";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Discussion" };

type Props = PageProps<"/o/[orgSlug]/projects/[projectKey]/discussion">;

export default function DiscussionPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Thread params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Thread({ params, searchParams }: Props) {
  const [{ orgSlug, projectKey }, query] = await Promise.all([params, searchParams]);
  const { org, project } = await getProject(orgSlug, projectKey);
  // Clients have one thread. Staff start in the team-only one, so nothing
  // reaches a client by accident.
  const internal = !org.isExternal && query.tab !== "client";
  const [thread, user, everyone] = await Promise.all([
    getProjectThread(project.id, internal),
    getCurrentUser(),
    getProjectPeople(project.id),
  ]);
  if (!thread) return <p className="text-sm text-muted-foreground">This project has no discussion thread.</p>;
  const people = org.isExternal
    ? everyone.filter((p) => p.isExternal)
    : internal
      ? everyone.filter((p) => !p.isExternal)
      : everyone;
  const base = `/o/${org.slug}/projects/${project.key}/discussion`;
  const tabs = [
    { href: `${base}?tab=team`, label: "Team only", icon: LockIcon, active: internal },
    { href: `${base}?tab=client`, label: "With clients", icon: EyeIcon, active: !internal },
  ];

  return (
    // Fills what is left of the screen below the project header.
    <div className="mx-auto flex h-[calc(100dvh-15rem)] min-h-96 max-w-3xl flex-col gap-3">
      {org.isExternal ? null : (
        <>
          <nav aria-label="Discussion" className="flex gap-2">
            {tabs.map(({ href, label, icon: Icon, active }) => (
              <Link
                key={label}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm",
                  active ? "border-primary bg-secondary font-medium" : "text-muted-foreground hover:bg-muted",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </Link>
            ))}
          </nav>
          <p className={cn("text-sm", internal ? "text-muted-foreground" : "font-medium text-accent-foreground")}>
            {internal ? "Only your team can read this." : "Clients on this project read everything here."}
          </p>
        </>
      )}
      <MessageThread
        key={thread.id}
        conversationId={thread.id}
        organizationId={project.organization_id}
        userId={user.id}
        people={people}
        staffLabel={org.isExternal ? `${org.name} team` : undefined}
        canPost
        className="flex-1"
        placeholder={internal ? "Message the team" : "Message everyone, including clients"}
      />
    </div>
  );
}
