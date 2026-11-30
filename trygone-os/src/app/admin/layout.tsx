import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { RefreshButton } from "@/components/shell/refresh-button";
import { NotificationsBell } from "@/components/shell/notifications-bell";
import { LeafMark } from "@/components/brand/logo";
import { getCurrentUser } from "@/lib/auth/dal";
import { requirePlatformAdmin } from "@/lib/platform/admin";
import { AdminSidebar } from "@/features/platform/components/admin-sidebar";
import { countPendingRequests } from "@/features/platform/queries";

export const metadata: Metadata = { title: { default: "Platform admin", template: "%s · Platform admin" } };

// Every page under /admin also calls requirePlatformAdmin() through its
// queries; this layout check is the first of two, not the only one.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center">
          <LeafMark className="size-10 animate-pulse text-primary" />
        </div>
      }
    >
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: ReactNode }) {
  await requirePlatformAdmin();
  const [user, pendingRequests, cookieStore] = await Promise.all([getCurrentUser(), countPendingRequests(), cookies()]);
  return (
    <SidebarProvider defaultWidth={Number(cookieStore.get("sidebar_width")?.value) || null}>
      <AdminSidebar
        user={{ name: user.displayName ?? user.fullName, email: user.email, avatarPath: user.avatarPath }}
        pendingRequests={pendingRequests}
      />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <Badge className="border-transparent bg-clay text-white">Platform admin</Badge>
          <span className="truncate text-sm text-muted-foreground max-sm:hidden">
            Changes here affect every organization. Every action is audited.
          </span>
          <span className="ml-auto flex items-center gap-2">
            <RefreshButton />
            <NotificationsBell userId={user.id} />
          </span>
        </header>
        <div className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Suspense fallback={<Skeleton className="h-96 w-full" />}>{children}</Suspense>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
