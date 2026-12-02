import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { Breadcrumbs } from "@/components/shell/breadcrumbs";
import { NotificationsBell } from "@/components/shell/notifications-bell";
import { RefreshButton } from "@/components/shell/refresh-button";
import { SearchButton } from "@/components/shell/search-button";
import { LeafMark } from "@/components/brand/logo";
import { getCurrentUser, getMyOrganizations, getOrganization } from "@/lib/auth/dal";
import { showPlatformAdminLink } from "@/lib/platform/admin";
import type { ShellOrg } from "@/components/shell/types";

// Every organization-scoped screen lives under /o/{slug}. The org is
// resolved from the user's own memberships, so an unknown or foreign slug is
// a 404. RLS re-authorizes every query regardless.

export default function OrganizationLayout({ children, params }: LayoutProps<"/o/[orgSlug]">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <OrganizationShell params={params}>{children}</OrganizationShell>
    </Suspense>
  );
}

async function OrganizationShell({ params, children }: { params: Promise<{ orgSlug: string }>; children: ReactNode }) {
  const { orgSlug } = await params;
  const [user, orgs, cookieStore] = await Promise.all([getCurrentUser(), getMyOrganizations(), cookies()]);
  // Cached list first; getOrganization re-checks the database for a just-joined org.
  const current = orgs.find((o) => o.slug === orgSlug) ?? (await getOrganization(orgSlug).catch(() => null));
  if (!current) notFound();
  const isPlatformAdmin = await showPlatformAdminLink(user.id);

  const toShell = (o: (typeof orgs)[number]): ShellOrg => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    logoPath: o.logoPath,
    roleKeys: o.roleKeys,
    permissions: o.permissions,
    isOwner: o.isOwner,
    isExternal: o.isExternal,
    isSuperAdmin: o.isSuperAdmin,
  });
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const defaultWidth = Number(cookieStore.get("sidebar_width")?.value) || null;

  return (
    <SidebarProvider defaultOpen={defaultOpen} defaultWidth={defaultWidth}>
      <AppSidebar
        org={toShell(current)}
        orgs={(orgs.some((o) => o.id === current.id) ? orgs : [...orgs, current]).map(toShell)}
        isPlatformAdmin={isPlatformAdmin}
        user={{ id: user.id, name: user.displayName ?? user.fullName, email: user.email, avatarPath: user.avatarPath }}
      />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur sm:px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <div className="min-w-0 flex-1">
            <Breadcrumbs orgSlug={current.slug} orgName={current.name} />
          </div>
          <SearchButton orgSlug={current.slug} />
          <RefreshButton orgSlug={current.slug} />
          <NotificationsBell userId={user.id} organizationId={current.id} />
        </header>
        <div className="min-w-0 max-w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-svh">
      <div className="hidden w-64 shrink-0 flex-col gap-3 p-3 md:flex">
        <Skeleton className="h-12 w-full" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
      <div className="flex flex-1 items-center justify-center">
        <LeafMark className="size-10 animate-pulse text-primary" />
      </div>
    </div>
  );
}
