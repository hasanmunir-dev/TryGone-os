import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileCertificates } from "@/features/certificates/components/profile-certificates";
import { getEmployeeProfiles } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { getDepartments } from "@/features/teams/queries";
import { getInternalOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Profile" };

type Props = PageProps<"/o/[orgSlug]/people/[userId]">;

export default function PersonPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Person params={params} />
      </Suspense>
    </div>
  );
}

async function Person({ params }: Pick<Props, "params">) {
  const { orgSlug, userId } = await params;
  const org = await getInternalOrganization(orgSlug);
  const directory = await getDirectory(org.id);
  const person = directory.find((p) => p.userId === userId && !p.isExternal);
  if (!person) notFound();
  const [profiles, departments] = await Promise.all([getEmployeeProfiles(org.id), getDepartments(org.id)]);
  const profile = profiles.find((p) => p.user_id === userId);

  const details: [string, string | number | null | undefined][] = [
    ["ID", person.memberNumber],
    ["Role", person.roles],
    ["Job title", profile?.job_title],
    ["Department", departments.find((d) => d.id === profile?.department_id)?.name],
  ];

  return (
    <div className="space-y-6">
      <Link href={`/o/${org.slug}/people`} className="text-sm text-muted-foreground hover:text-foreground">
        ← People
      </Link>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="font-serif text-2xl font-normal">{person.name}</CardTitle>
            <CardDescription>{person.email}</CardDescription>
          </div>
          {can(org, "hr.view") || can(org, "hr.manage") ? (
            <Link href={`/o/${org.slug}/hr/employees/${userId}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              HR record
            </Link>
          ) : null}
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
      <ProfileCertificates org={org} userId={userId} memberNumber={person.memberNumber} />
    </div>
  );
}
