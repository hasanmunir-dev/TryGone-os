"use client";

import Link from "next/link";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import type { ShellOrg } from "./types";

function OrgMark({ name }: { name: string }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-serif text-base text-sidebar-primary-foreground">
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export function OrgSwitcher({ current, orgs }: { current: ShellOrg; orgs: ShellOrg[] }) {
  const roles = current.roleKeys.map((k) => k.replace(/_/g, " ")).join(", ");
  const roleLabel = current.isSuperAdmin ? "Super admin" : current.isOwner ? "Owner" : roles || "Member";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}>
            <OrgMark name={current.name} />
            <span className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-semibold">{current.name}</span>
              <span className="truncate text-xs text-muted-foreground capitalize">{roleLabel}</span>
            </span>
            <ChevronsUpDownIcon className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Organizations</DropdownMenuLabel>
              {orgs.map((org) => (
                <DropdownMenuItem key={org.id} render={<Link href={`/o/${org.slug}`} />}>
                  <span className="flex size-6 items-center justify-center rounded-sm border font-serif text-xs">
                    {org.name[0]?.toUpperCase()}
                  </span>
                  <span className="truncate">{org.name}</span>
                  {org.id === current.id ? <CheckIcon className="ml-auto" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            {current.isSuperAdmin ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href="/onboarding" />}>
                  <PlusIcon /> Create organization
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
