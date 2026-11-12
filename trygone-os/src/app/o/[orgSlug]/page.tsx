import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon, CheckCircle2Icon, CircleIcon, ShieldCheckIcon, UsersIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/dal";
import { getOrganizationOverview } from "@/lib/data/organization";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ params }: PageProps<"/o/[orgSlug]">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard params={params} />
    </Suspense>
  );
}

async function Dashboard({ params }: { params: PageProps<"/o/[orgSlug]">["params"] }) {
  const { orgSlug } = await params;
  // Membership-checked, then served from the server cache (tag org:{id}).
  const [user, { org, activeMembers, roles }] = await Promise.all([getCurrentUser(), getOrganizationOverview(orgSlug)]);
  const members = { count: activeMembers };

  const myRoles = roles.filter((r) => org.roleKeys.includes(r.key)).map((r) => r.name);
  const firstName = (user.fullName ?? user.email).split(/[\s@]/)[0];

  const checklist = [
    { label: "Create your organization", done: true },
    { label: "Complete your profile", done: Boolean(user.fullName), href: "/account" },
    { label: "Invite your team", done: (members.count ?? 0) > 1, soon: true },
    { label: "Review roles and permissions", done: false, href: `/o/${org.slug}/settings/roles` },
    { label: "Start your first project", done: false, soon: true },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <p className="font-hand text-xl text-accent-foreground">Welcome back,</p>
        <h1 className="font-serif text-4xl capitalize">{firstName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Here&apos;s {org.name} at a glance.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <UsersIcon className="size-4" /> Active members
            </CardDescription>
            <CardTitle className="font-serif text-4xl font-normal">{members.count ?? "—"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <ShieldCheckIcon className="size-4" /> Your roles
            </CardDescription>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {myRoles.length ? myRoles.map((r) => <Badge key={r} variant="secondary">{r}</Badge>) : <span className="text-sm">Member</span>}
            </div>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Permissions you hold</CardDescription>
            <CardTitle className="font-serif text-4xl font-normal">{org.permissions.length}</CardTitle>
          </CardHeader>
          <CardContent className="-mt-2">
            <Link href={`/o/${org.slug}/settings/roles`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
              See what each role can do <ArrowRightIcon className="size-3.5" />
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl font-normal">Getting started</CardTitle>
          <CardDescription>Set up the basics. More modules switch on as they ship.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {checklist.map((item) => (
              <li key={item.label} className="flex items-center gap-3 py-3">
                {item.done ? (
                  <CheckCircle2Icon className="size-5 text-primary" />
                ) : (
                  <CircleIcon className="size-5 text-muted-foreground/50" />
                )}
                <span className={item.done ? "text-muted-foreground line-through decoration-1" : ""}>{item.label}</span>
                {item.soon && !item.done ? <Badge variant="outline" className="ml-auto">Coming soon</Badge> : null}
                {item.href && !item.done ? (
                  <Link href={item.href} className="ml-auto inline-flex items-center gap-1 text-sm text-primary hover:underline">
                    Open <ArrowRightIcon className="size-3.5" />
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <Skeleton className="h-16 w-64" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
