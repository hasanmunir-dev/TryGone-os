"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { NAV } from "./nav";
import { MessagesBadge } from "./messages-badge";
import { OrgSwitcher } from "./org-switcher";
import { UserMenuClient } from "./user-menu-client";
import type { ShellOrg, ShellUser } from "./types";

export function AppSidebar({
  org,
  orgs,
  user,
  isPlatformAdmin,
}: {
  org: ShellOrg;
  orgs: ShellOrg[];
  user: ShellUser;
  isPlatformAdmin?: boolean;
}) {
  const pathname = usePathname();
  const base = `/o/${org.slug}`;

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <OrgSwitcher current={org} orgs={orgs} />
      </SidebarHeader>
      <SidebarContent>
        {NAV.map((section, i) => {
          const items = section.items.filter(
            (item) =>
              (!org.isExternal || item.client) && (!item.permission || [item.permission].flat().some((p) => org.permissions.includes(p))),
          );
          if (items.length === 0) return null;
          return (
            <SidebarGroup key={section.label ?? i}>
              {section.label ? <SidebarGroupLabel>{section.label}</SidebarGroupLabel> : null}
              <SidebarMenu>
                {items.map((item) => {
                  const href = base + item.href;
                  // "/settings" has sibling items below it; other sections own their sub-pages.
                  const active =
                    item.href === "" || item.href === "/settings"
                      ? pathname === href
                      : pathname === href || pathname.startsWith(`${href}/`);
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.label}>
                      <SidebarMenuButton isActive={active} tooltip={item.label} render={<Link href={href} />}>
                        <Icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                      {item.href === "/messages" ? <MessagesBadge organizationId={org.id} /> : null}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenuClient inSidebar isPlatformAdmin={isPlatformAdmin} user={user} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
