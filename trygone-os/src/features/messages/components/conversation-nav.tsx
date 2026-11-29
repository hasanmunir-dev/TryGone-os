"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { FolderKanbanIcon, HashIcon, LockIcon, UserIcon, UsersIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "../queries";

/** Two panes on wide screens; on phones the list, or the open conversation. */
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
    <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className={cn("space-y-4", open && "hidden md:block")}>{list}</aside>
      <div className={cn("min-w-0", !open && "hidden md:block")}>{children}</div>
    </div>
  );
}

export function ConversationLinks({
  orgBase,
  title,
  items,
  empty,
}: {
  orgBase: string;
  title: string;
  items: ConversationSummary[];
  empty?: string;
}) {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const current = tab ? `${pathname}?tab=${tab}` : pathname;
  if (!items.length && !empty) return null;

  return (
    <nav aria-label={title}>
      <h2 className="mb-1 px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      {items.length ? (
        <ul>
          {items.map((c) => {
            const href = c.projectKey
              ? `${orgBase}/projects/${c.projectKey}/discussion?tab=${c.isInternal ? "team" : "client"}`
              : `${orgBase}/messages/${c.id}`;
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
            return (
              <li key={c.id}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                    active ? "bg-secondary font-medium" : "hover:bg-muted",
                    c.unread > 0 && "font-semibold",
                  )}
                >
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{c.title}</span>
                  {c.unread > 0 && !active ? (
                    <span className="ml-auto rounded-full bg-clay px-1.5 text-[0.65rem] leading-4 text-white">
                      {c.unread > 99 ? "99+" : c.unread}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-2 text-sm text-muted-foreground">{empty}</p>
      )}
    </nav>
  );
}
