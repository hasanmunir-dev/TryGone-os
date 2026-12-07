import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UserAvatar } from "@/components/shell/user-avatar";
import { ProfileCertificates } from "@/features/certificates/components/profile-certificates";
import { getEmployeeProfiles } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { getDepartments, getTeams } from "@/features/teams/queries";
import { getCurrentUser, getInternalOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Profile" };

type Props = PageProps<"/o/[orgSlug]/people/[userId]">;

export default function PersonPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Person params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Person({ params, searchParams }: Props) {
  const [{ orgSlug, userId }, query] = await Promise.all([params, searchParams]);
  const org = await getInternalOrganization(orgSlug);
  const [directory, me] = await Promise.all([getDirectory(org.id), getCurrentUser()]);
  const person = directory.find((p) => p.userId === userId && !p.isExternal);
  if (!person) notFound();
  const [profiles, departments, teams] = await Promise.all([
    getEmployeeProfiles(org.id),
    getDepartments(org.id),
    getTeams(org.id),
  ]);
  const profile = profiles.find((p) => p.user_id === userId);

  const details: [string, string | number | null | undefined][] = [
    ["ID", person.memberNumber],
    ["Role", person.roles],
    ["Job title", profile?.job_title],
    ["Department", departments.find((d) => d.id === profile?.department_id)?.name],
    ["Teams", teams.filter((t) => t.team_members.some((m) => m.user_id === userId)).map((t) => t.name).join(", ")],
  ];

  return (
    <div className="space-y-6">
      <Link href={`/o/${org.slug}/people`} className="text-sm text-muted-foreground hover:text-foreground">
        ← People
      </Link>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <UserAvatar name={person.name} email={person.email} path={person.avatarPath} className="size-16" />
            <div className="min-w-0">
              <CardTitle className="font-serif text-2xl font-normal">{person.name}</CardTitle>
              <CardDescription>{person.email}</CardDescription>
            </div>
          </div>
          <div className="flex gap-2">
            {userId === me.id ? (
              <Link href="/account" className={buttonVariants({ size: "sm" })}>
                Edit my profile
              </Link>
            ) : null}
            {can(org, "hr.view") || can(org, "hr.manage") ? (
              <Link href={`/o/${org.slug}/hr/employees/${userId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                HR record
              </Link>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2">
            {details.map(([term, value]) => (
              <div key={term}>
                <dt className="text-xs text-muted-foreground">{term}</dt>
                <dd className="text-sm">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <ProfileCertificates org={org} userId={userId} memberNumber={person.memberNumber} query={query} />
    </div>
  );
}
