import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser, type MyOrganization } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { can } from "@/lib/permissions/keys";
import { getCertificates } from "../queries";
import { SECTIONS, type SectionKey } from "../sections";
import { CertificateTable } from "./certificate-table";

type Props = { org: MyOrganization; userId: string; memberNumber: number | null };

/** The certificates and letters on someone's profile, with "generate" for issuers. */
export async function ProfileCertificates(props: Props) {
  const user = await getCurrentUser();
  // Letters are private: the person named and HR only.
  const letters = user.id === props.userId || can(props.org, SECTIONS.letters.issue);
  return (
    <>
      <ProfileDocuments {...props} section="certificates" />
      {letters ? <ProfileDocuments {...props} section="letters" /> : null}
    </>
  );
}

async function ProfileDocuments({ org, userId, memberNumber, section }: Props & { section: SectionKey }) {
  const { types, issue, title, noun, plural } = SECTIONS[section];
  const issuer = can(org, issue);
  // Issuers also see revoked and unfinished ones, to look after them.
  const [rows, timeZone] = await Promise.all([
    getCertificates(org.id, { types, userId, publishedOnly: !issuer }),
    getViewerTimeZone(org.id),
  ]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="font-serif text-xl font-normal">{title}</CardTitle>
        {issuer && memberNumber !== null ? (
          <Link href={`/o/${org.slug}/${section}/new?people=${userId}`} className={buttonVariants({ size: "sm" })}>
            <PlusIcon data-icon="inline-start" /> Generate {noun}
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
          empty={`No ${plural} yet.`}
        />
      </CardContent>
    </Card>
  );
}
