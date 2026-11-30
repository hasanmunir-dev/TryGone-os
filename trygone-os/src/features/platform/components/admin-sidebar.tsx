"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftIcon, BugIcon, InboxIcon, BuildingIcon, LayoutDashboardIcon, MailIcon, ScrollTextIcon, ShieldIcon, UsersIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { UserMenuClient } from "@/components/shell/user-menu-client";

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboardIcon, exact: true },
  { href: "/admin/requests", label: "Requests", icon: InboxIcon },
  { href: "/admin/organizations", label: "Organizations", icon: BuildingIcon },
  { href: "/admin/users", label: "Users", icon: UsersIcon },
  { href: "/admin/email", label: "Email", icon: MailIcon },
  { href: "/admin/errors", label: "Errors", icon: BugIcon },
  { href: "/admin/audit", label: "Audit log", icon: ScrollTextIcon },
];

export function AdminSidebar({
  user,
  pendingRequests,
}: {
  user: { name: string | null; email: string; avatarPath: string | null };
  pendingRequests: number;
}) {
  const pathname = usePathname();
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/admin" />}>
              <span className="flex size-8 items-center justify-center rounded-md bg-clay text-white">
                <ShieldIcon className="size-4" />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="font-serif text-base">TryGone OS</span>
                <span className="text-xs text-muted-foreground">Platform admin</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Platform</SidebarGroupLabel>
          <SidebarMenu>
            {NAV.map((item) => {
              const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
              return (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton isActive={active} tooltip={item.label} render={<Link href={item.href} />}>
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                  {item.href === "/admin/requests" && pendingRequests ? (
                    <SidebarMenuBadge className="rounded-full bg-clay text-white">{pendingRequests}</SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup className="mt-auto">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip="Back to workspace" render={<Link href="/app" />}>
                <ArrowLeftIcon />
                <span>Back to workspace</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenuClient inSidebar user={user} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
