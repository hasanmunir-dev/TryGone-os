import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { CertificateTable } from "@/features/certificates/components/certificate-table";
import { CERTIFICATE_LIMIT, getCertificates } from "@/features/certificates/queries";
import { getDirectory } from "@/features/members/directory";
import { getCurrentUser, getInternalOrganization } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Certificates" };

type Props = PageProps<"/o/[orgSlug]/certificates">;

export default function CertificatesPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Certificates params={params} />
      </Suspense>
    </div>
  );
}

async function Certificates({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  const [org, user] = await Promise.all([getInternalOrganization(orgSlug), getCurrentUser()]);
  const issuer = can(org, "certificates.issue");
  const [directory, mine, all, timeZone] = await Promise.all([
    getDirectory(org.id),
    getCertificates(org.id, { userId: user.id, publishedOnly: true }),
    issuer ? getCertificates(org.id) : [],
    getViewerTimeZone(org.id),
  ]);
  const numbers = new Map(directory.map((p) => [p.userId, p.memberNumber]));
  const myNumber = numbers.get(user.id);

  return (
    <>
      <PageHeader
        title="Certificates"
        description={issuer ? "Generate certificates and look after the ones you issued." : "Certificates issued to you."}
        actions={
          <>
            {can(org, "org.manage") ? (
              <Link href={`/o/${org.slug}/certificates/templates`} className={buttonVariants({ variant: "outline" })}>
                Templates
              </Link>
            ) : null}
            {issuer ? (
              <Link href={`/o/${org.slug}/certificates/new`} className={buttonVariants()}>
                <PlusIcon data-icon="inline-start" /> Generate certificates
              </Link>
            ) : null}
          </>
        }
      />
      <div className="space-y-6">
        {org.membershipId ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">My certificates</CardTitle>
              {myNumber ? <CardDescription>Your ID is {myNumber}.</CardDescription> : null}
            </CardHeader>
            <CardContent>
              <CertificateTable orgSlug={org.slug} rows={mine} memberNumbers={numbers} timeZone={timeZone} empty="You have no certificates yet." />
            </CardContent>
          </Card>
        ) : null}
        {issuer ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">Issued by {org.name}</CardTitle>
              <CardDescription>
                {all.length === CERTIFICATE_LIMIT ? `The latest ${CERTIFICATE_LIMIT}.` : `${all.length} in total.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CertificateTable
                orgSlug={org.slug}
                rows={all}
                memberNumbers={numbers}
                showRecipient
                manage
                timeZone={timeZone}
                empty="Nothing issued yet."
              />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
