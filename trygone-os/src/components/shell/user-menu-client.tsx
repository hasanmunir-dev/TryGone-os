"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { BellIcon, BriefcaseBusinessIcon, ChevronsUpDownIcon, LaptopIcon, LockIcon, LogOutIcon, MoonIcon, ShieldIcon, SunIcon, UserIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import { UserAvatar } from "./user-avatar";

type MenuUser = { name: string | null; email: string; avatarPath: string | null };

export function UserMenuClient({
  user,
  compact,
  inSidebar,
  isPlatformAdmin,
}: {
  user: MenuUser;
  compact?: boolean;
  inSidebar?: boolean;
  isPlatformAdmin?: boolean;
}) {
  const { theme, setTheme } = useTheme();
  const [pending, startTransition] = useTransition();

  const trigger = inSidebar ? (
    <DropdownMenuTrigger
      render={
        <SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />
      }
    >
      <UserAvatar name={user.name} email={user.email} path={user.avatarPath} />
      <span className="grid flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{user.name ?? user.email}</span>
        <span className="truncate text-xs text-muted-foreground">{user.email}</span>
      </span>
      <ChevronsUpDownIcon className="ml-auto size-4" />
    </DropdownMenuTrigger>
  ) : (
    <DropdownMenuTrigger
      render={<Button variant="ghost" size={compact ? "icon" : "default"} className="rounded-full" aria-label="Account menu" />}
    >
      <UserAvatar name={user.name} email={user.email} path={user.avatarPath} className="size-7" />
    </DropdownMenuTrigger>
  );

  return (
    <DropdownMenu>
      {trigger}
      <DropdownMenuContent align="end" side={inSidebar ? "top" : "bottom"} className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="py-2">
            <span className="block truncate text-sm font-medium text-foreground">{user.name ?? "Your account"}</span>
            <span className="block truncate text-xs font-normal">{user.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href="/account" />}>
            <UserIcon /> Profile
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/account/work" />}>
            <BriefcaseBusinessIcon /> My work
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/account/notifications" />}>
            <BellIcon /> Notification settings
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/account/security" />}>
            <LockIcon /> Password and security
          </DropdownMenuItem>
          {isPlatformAdmin ? (
            <DropdownMenuItem render={<Link href="/admin" />}>
              <ShieldIcon /> Platform admin
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={(v) => setTheme(String(v))}>
            <DropdownMenuRadioItem value="light">
              <SunIcon /> Light
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">
              <MoonIcon /> Dark
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">
              <LaptopIcon /> System
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={pending} onClick={() => startTransition(() => signOut())}>
          <LogOutIcon /> {pending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
