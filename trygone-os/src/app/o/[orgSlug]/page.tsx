import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon, CheckCircle2Icon, CircleIcon, ShieldCheckIcon, UsersIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { MyTaskList } from "@/features/projects/components/my-tasks";
import { getMyTasks, getProjects } from "@/features/projects/queries";
import { getCurrentUser, getOrganization, type MyOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";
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
  const membership = await getOrganization(orgSlug);
  if (membership.isExternal) return <ClientDashboard org={membership} />;
  const projects = await getProjects(membership.id);
  // Membership-checked, then served from the server cache (tag org:{id}).
  const [user, { org, activeMembers, roles }] = await Promise.all([getCurrentUser(), getOrganizationOverview(orgSlug)]);
  const members = { count: activeMembers };

  const myRoles = roles.filter((r) => org.roleKeys.includes(r.key)).map((r) => r.name);
  const firstName = (user.fullName ?? user.email).split(/[\s@]/)[0];

  const checklist = [
    { label: "Create your organization", done: true },
    { label: "Complete your profile", done: Boolean(user.fullName), href: "/account" },
    {
      label: "Invite your team",
      done: (members.count ?? 0) > 1,
      href: can(org, "members.invite") ? `/o/${org.slug}/people` : undefined,
    },
    { label: "Review roles and permissions", done: false, href: `/o/${org.slug}/settings/roles` },
    { label: "Start your first project", done: projects.length > 0, href: `/o/${org.slug}/projects` },
    { label: "Set up teams", done: false, href: `/o/${org.slug}/teams` },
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
          <CardDescription>Set up the basics.</CardDescription>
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

/** Clients see their projects and their own tasks, nothing about the organization. */
async function ClientDashboard({ org }: { org: MyOrganization }) {
  const [user, projects, tasks] = await Promise.all([getCurrentUser(), getProjects(org.id), getMyTasks(org.id)]);
  const firstName = (user.fullName ?? user.email).split(/[\s@]/)[0];

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="font-serif text-4xl capitalize">{firstName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your work with {org.name}.</p>
      </div>
      <section className="space-y-3">
        <h2 className="font-serif text-2xl">Your projects</h2>
        {projects.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {projects.map((p) => (
              <li key={p.id} className="rounded-xl border bg-card p-4">
                <Link href={`/o/${org.slug}/projects/${p.key}`} className="font-serif text-xl hover:underline">
                  {p.name}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {p.doneTasks} of {p.totalTasks} tasks done
                </p>
                <Link
                  href={`/o/${org.slug}/projects/${p.key}/discussion`}
                  className="mt-3 inline-flex items-center gap-1 text-sm text-primary hover:underline"
                >
                  Message the team <ArrowRightIcon className="size-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
            You haven&apos;t been added to a project yet.
          </p>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-serif text-2xl">Assigned to you</h2>
        <MyTaskList orgSlug={org.slug} tasks={tasks} />
      </section>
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
