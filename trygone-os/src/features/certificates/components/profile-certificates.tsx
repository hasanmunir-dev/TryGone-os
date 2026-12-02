import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MyOrganization } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { can } from "@/lib/permissions/keys";
import { getCertificates } from "../queries";
import { CertificateTable } from "./certificate-table";

/** The certificates on someone's profile, with "generate" for issuers. */
export async function ProfileCertificates({
  org,
  userId,
  memberNumber,
}: {
  org: MyOrganization;
  userId: string;
  memberNumber: number | null;
}) {
  const issuer = can(org, "certificates.issue");
  // Issuers also see revoked and unfinished ones, to look after them.
  const [rows, timeZone] = await Promise.all([
    getCertificates(org.id, { userId, publishedOnly: !issuer }),
    getViewerTimeZone(org.id),
  ]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="font-serif text-xl font-normal">Certificates</CardTitle>
        {issuer && memberNumber !== null ? (
          <Link href={`/o/${org.slug}/certificates/new?people=${userId}`} className={buttonVariants({ size: "sm" })}>
            <PlusIcon data-icon="inline-start" /> Generate certificate
          </Link>
        ) : null}
      </CardHeader>
      <CardContent>
        <CertificateTable
          orgSlug={org.slug}
          rows={rows}
          memberNumbers={new Map([[userId, memberNumber]])}
          manage={issuer}
          timeZone={timeZone}
          empty="No certificates yet."
        />
      </CardContent>
    </Card>
  );
}
