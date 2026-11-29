import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PANELS, STATS, type Panel, type Stat } from "@/features/dashboard/cards";
import { dashboardFor } from "@/features/dashboard/roles";
import { getCurrentUser, getOrganization } from "@/lib/auth/dal";
import { getRoleMatrix } from "@/lib/data/organization";
import { cn } from "@/lib/utils";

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
  const [org, user] = await Promise.all([getOrganization(orgSlug), getCurrentUser()]);
  const dashboard = dashboardFor(org);
  const scope = { org, userId: user.id };
  const [stats, panels, roleNames] = await Promise.all([
    Promise.all(dashboard.stats.map(async (key) => ({ key, ...((await STATS[key](scope)) as Stat) }))),
    Promise.all(dashboard.panels.map(async (key) => ({ key, ...((await PANELS[key](scope)) as Panel) }))),
    // Clients are told nothing about how the organization is set up.
    org.isExternal
      ? []
      : getRoleMatrix(orgSlug).then(({ roles }) => roles.filter((r) => org.roleKeys.includes(r.key)).map((r) => r.name)),
  ]);
  const firstName = (user.displayName ?? user.fullName ?? user.email).split(/[\s@]/)[0];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <p className="font-hand text-xl text-accent-foreground">Welcome back,</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-4xl capitalize">{firstName}</h1>
          {org.isSuperAdmin && !org.roleKeys.length ? <Badge variant="secondary">Super admin</Badge> : null}
          {roleNames.map((role) => (
            <Badge key={role} variant="secondary">
              {role}
            </Badge>
          ))}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {org.isExternal ? `Your work with ${org.name}.` : `${org.name}.`} {dashboard.intro}
        </p>
      </div>

      <ul aria-label="Statistics" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.map(({ key, label, value, hint, href, icon: Icon, alert }) => {
          const body = (
            <>
              <span className="flex items-start gap-2 text-xs text-muted-foreground">
                <Icon className={cn("size-4 shrink-0", alert && "text-destructive")} />
                {label}
              </span>
              <span className={cn("block font-serif text-3xl", alert && "text-destructive", String(value).length > 6 && "text-xl")}>
                {value}
              </span>
              {hint ? <span className="block truncate text-xs text-muted-foreground">{hint}</span> : null}
            </>
          );
          const box = "flex h-full flex-col gap-2 rounded-xl border bg-card p-4";
          return (
            <li key={key} data-stat={key}>
              {href ? (
                <Link href={href} className={cn(box, "transition-colors hover:border-primary/50")}>
                  {body}
                </Link>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="grid gap-4 lg:grid-cols-2">
        {panels.map((panel) => (
          <Card key={panel.key}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="font-serif text-xl font-normal">{panel.title}</CardTitle>
              {panel.href ? (
                <Link href={panel.href} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                  View all <ArrowRightIcon className="size-3.5" />
                </Link>
              ) : null}
            </CardHeader>
            <CardContent>
              {panel.rows.length ? (
                <ul className="divide-y">
                  {panel.rows.map((row) => (
                    <li key={row.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                      {row.href ? (
                        <Link href={row.href} className="block truncate text-sm font-medium hover:underline">
                          {row.title}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-medium">{row.title}</p>
                      )}
                      {row.progress ? (
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${row.progress.total ? (row.progress.done / row.progress.total) * 100 : 0}%` }}
                          />
                        </div>
                      ) : null}
                      {row.detail ? <p className="truncate text-xs text-muted-foreground">{row.detail}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <CardDescription>{panel.empty}</CardDescription>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Skeleton className="h-20 w-64" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}
