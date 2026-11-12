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
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { NAV } from "./nav";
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
          const items = section.items.filter((item) => !item.permission || org.permissions.includes(item.permission));
          if (items.length === 0) return null;
          return (
            <SidebarGroup key={section.label ?? i}>
              {section.label ? <SidebarGroupLabel>{section.label}</SidebarGroupLabel> : null}
              <SidebarMenu>
                {items.map((item) => {
                  const href = base + item.href;
                  const active = item.href === "" ? pathname === base : pathname === href;
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.label}>
                      {item.soon ? (
                        <SidebarMenuButton
                          disabled
                          aria-disabled
                          tooltip={`${item.label} (coming soon)`}
                          className="opacity-55"
                        >
                          <Icon />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      ) : (
                        <SidebarMenuButton isActive={active} tooltip={item.label} render={<Link href={href} />}>
                          <Icon />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      )}
                      {item.soon ? (
                        <SidebarMenuBadge className="text-[0.65rem] font-normal tracking-wide text-muted-foreground uppercase">
                          Soon
                        </SidebarMenuBadge>
                      ) : null}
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
            <UserMenuClient inSidebar isPlatformAdmin={isPlatformAdmin} user={{ name: user.name, email: user.email }} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
