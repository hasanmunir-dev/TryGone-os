import Link from "next/link";
import { EyeIcon, LockIcon } from "lucide-react";
import { getProject, getProjectPeople, getProjectThread } from "@/features/projects/queries";
import { getCurrentUser } from "@/lib/auth/dal";
import { cn } from "@/lib/utils";
import type { ChatHeaderProps } from "./chat-header";
import { MessageThread } from "./message-thread";

/**
 * A project's chat, the same in the project and in Messages: staff switch
 * between the team-only thread and the one clients read; clients have one.
 */
export async function ProjectDiscussion({
  orgSlug,
  projectKey,
  internal: wantsInternal,
  tabs,
  header,
}: {
  orgSlug: string;
  projectKey: string;
  internal: boolean;
  /** Where each thread lives on this screen. */
  tabs: { team: string; client: string };
  /** What surrounds the chat's name here. */
  header?: ChatHeaderProps;
}) {
  const { org, project } = await getProject(orgSlug, projectKey);
  const internal = !org.isExternal && wantsInternal;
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
  const links = [
    { href: tabs.team, label: "Team only", icon: LockIcon, active: internal },
    { href: tabs.client, label: "With clients", icon: EyeIcon, active: !internal },
  ];

  const switcher = org.isExternal ? null : (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
      <nav aria-label="Discussion" className="flex gap-2">
        {links.map(({ href, label, icon: Icon, active }) => (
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
    </div>
  );

  return (
    <MessageThread
      key={thread.id}
      header={{ subtitle: `${people.length} ${people.length === 1 ? "person" : "people"}`, ...header }}
      toolbar={switcher}
      info={{
        orgSlug: org.slug,
        title: org.isExternal ? project.name : `${project.name} · ${internal ? "team" : "clients"}`,
        kind: "project",
        projectKey: project.key,
        isMember: true,
        canModerate: false,
        isExternal: org.isExternal,
      }}
      conversationId={thread.id}
      organizationId={project.organization_id}
      userId={user.id}
      people={people}
      staffLabel={org.isExternal ? `${org.name} team` : undefined}
      canPost
      className="flex-1"
      placeholder={internal ? "Message the team" : "Message everyone, including clients"}
    />
  );
}
