"use client";

import { SidebarMenuBadge } from "@/components/ui/sidebar";
import { useChatUnread, useOpenConversations } from "@/features/messages/chat-store";

/** How many chats have something unread. A dot when the sidebar is narrow. */
export function MessagesBadge({ organizationId }: { organizationId: string }) {
  const counts = useChatUnread(organizationId);
  const open = useOpenConversations();
  // The chat on screen is being read as it arrives.
  const chats = counts ? [...counts].filter(([id, c]) => c.unread > 0 && !open.has(id)).length : 0;
  if (!chats) return null;
  const label = `${chats} unread ${chats === 1 ? "chat" : "chats"}`;
  return (
    <>
      <SidebarMenuBadge aria-label={label} title={label} className="rounded-full bg-clay text-white peer-hover/menu-button:text-white peer-data-active/menu-button:text-white">
        {chats > 99 ? "99+" : chats}
      </SidebarMenuBadge>
      <span
        aria-hidden
        className="pointer-events-none absolute top-1 right-1 hidden size-2 rounded-full bg-clay group-data-[collapsible=icon]:block"
      />
    </>
  );
}
