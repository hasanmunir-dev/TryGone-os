import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess, PageHeader } from "@/components/shell/page-header";
import { CertificateGenerator } from "@/features/certificates/components/generator";
import { driveConfigured } from "@/features/certificates/drive";
import { getTemplate, getTemplates } from "@/features/certificates/template-queries";
import { today } from "@/features/certificates/today";
import { getDirectory } from "@/features/members/directory";
import { getOrganizationProfile } from "@/lib/data/organization";
import { orgLogoUrl } from "@/lib/org-logo";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Generate certificates" };

type Props = PageProps<"/o/[orgSlug]/certificates/new">;

export default function NewCertificatePage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHeader
        title="Generate certificates"
        description="Choose who they are for, fill in the details and check the preview."
      />
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Generator params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Generator({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const { org, profile } = await getOrganizationProfile(orgSlug);
  if (!can(org, "certificates.issue")) return <NoAccess permission="certificates.issue" />;

  const templates = await getTemplates(org.id);
  const chosen = templates.find((t) => t.id === query.template) ?? templates[0];
  const template = chosen ? await getTemplate(org.id, chosen.id) : null;
  if (!template) return <NoTemplate orgSlug={org.slug} canAdd={can(org, "org.manage")} />;

  const directory = await getDirectory(org.id);
  const people = directory.flatMap((p) =>
    !p.isExternal && p.memberNumber !== null
      ? [{ userId: p.userId, name: p.name, email: p.email, roles: p.roles, memberNumber: p.memberNumber }]
      : [],
  );
  const known = new Set(people.map((p) => p.userId));
  const requested = typeof query.people === "string" ? query.people.split(",") : [];

  return (
    <CertificateGenerator
      // Another template or starting selection starts the form afresh.
      key={`${template.id}:${requested.join(",")}`}
      orgSlug={org.slug}
      templates={templates.map((t) => ({ id: t.id, name: t.name }))}
      template={template}
      organization={{ name: org.name, website: profile.website, today: today(profile.timezone) }}
      orgLogo={org.logoPath ? orgLogoUrl(org.logoPath) : null}
      people={people}
      initialSelected={requested.filter((id) => known.has(id))}
      driveReady={driveConfigured()}
    />
  );
}

function NoTemplate({ orgSlug, canAdd }: { orgSlug: string; canAdd: boolean }) {
  return (
    <Card className="max-w-xl">
      <CardContent className="space-y-3">
        <h2 className="font-serif text-xl">No certificate template yet</h2>
        <p className="text-sm text-muted-foreground">
          {canAdd
            ? "Add your organization's certificate design once. After that you can generate from it whenever you need."
            : "Ask an owner or administrator to add your organization's certificate design."}
        </p>
        {canAdd ? (
          <Link href={`/o/${orgSlug}/certificates/templates/add`} className={buttonVariants()}>
            Add template
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
