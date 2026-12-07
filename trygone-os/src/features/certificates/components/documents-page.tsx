import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shell/page-header";
import { getDirectory } from "@/features/members/directory";
import { getCurrentUser, getInternalOrganization } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { can } from "@/lib/permissions/keys";
import { CERTIFICATE_LIMIT, getCertificates } from "../queries";
import { SECTIONS, type SectionKey } from "../sections";
import { CertificateTable } from "./certificate-table";

/** The certificates or letters screen: your own, and all of them for issuers. */
export async function DocumentsPage({ orgSlug, section }: { orgSlug: string; section: SectionKey }) {
  const { types, issue, manageTemplates, title, noun, plural } = SECTIONS[section];
  const [org, user] = await Promise.all([getInternalOrganization(orgSlug), getCurrentUser()]);
  const issuer = can(org, issue);
  const [directory, mine, all, timeZone] = await Promise.all([
    getDirectory(org.id),
    getCertificates(org.id, { types, userId: user.id, publishedOnly: true }),
    issuer ? getCertificates(org.id, { types }) : [],
    getViewerTimeZone(org.id),
  ]);
  const numbers = new Map(directory.map((p) => [p.userId, p.memberNumber]));
  const myNumber = numbers.get(user.id);
  const base = `/o/${org.slug}/${section}`;

  return (
    <>
      <PageHeader
        title={title}
        description={
          issuer
            ? section === "letters"
              ? "Generate offer and experience letters, and look after the ones you issued."
              : "Generate certificates and look after the ones you issued."
            : `${title} issued to you.`
        }
        actions={
          <>
            {manageTemplates.some((p) => can(org, p)) ? (
              <Link href={`${base}/templates`} className={buttonVariants({ variant: "outline" })}>
                Templates
              </Link>
            ) : null}
            {issuer ? (
              <Link href={`${base}/new`} className={buttonVariants()}>
                <PlusIcon data-icon="inline-start" /> Generate {plural}
              </Link>
            ) : null}
          </>
        }
      />
      <div className="space-y-6">
        {org.membershipId ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">My {plural}</CardTitle>
              {myNumber ? <CardDescription>Your ID is {myNumber}.</CardDescription> : null}
            </CardHeader>
            <CardContent>
              <CertificateTable orgSlug={org.slug} rows={mine} memberNumbers={numbers} timeZone={timeZone} empty={`You have no ${plural} yet.`} />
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
                empty={`No ${noun} has been issued yet.`}
              />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
