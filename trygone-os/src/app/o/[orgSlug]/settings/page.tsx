import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { getOrganizationProfile } from "@/lib/data/organization";
import { can } from "@/lib/permissions/keys";
import { OrganizationProfileForm } from "@/features/organizations/components/organization-profile-form";
import { LogoUploader } from "@/features/organizations/components/logo-uploader";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage({ params }: PageProps<"/o/[orgSlug]/settings">) {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Organization settings" description="Your organization's profile and defaults." />
      <Suspense fallback={<Skeleton className="h-80 w-full" />}>
        <Settings params={params} />
      </Suspense>
    </div>
  );
}

async function Settings({ params }: { params: PageProps<"/o/[orgSlug]/settings">["params"] }) {
  const { orgSlug } = await params;
  const { org, profile: row } = await getOrganizationProfile(orgSlug);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl font-normal">Logo</CardTitle>
          <CardDescription>Shown in the sidebar to everyone in the organization.</CardDescription>
        </CardHeader>
        <CardContent>
          <LogoUploader
            organizationId={org.id}
            orgSlug={org.slug}
            name={row.name}
            logoPath={org.logoPath}
            canEdit={can(org, "org.manage")}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-2xl font-normal">Profile</CardTitle>
          <CardDescription>
            Workspace address <code className="rounded bg-muted px-1 py-0.5 text-xs">/o/{row.slug}</code>{" "}
            can&apos;t be changed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrganizationProfileForm
            organizationId={org.id}
            orgSlug={org.slug}
            canEdit={can(org, "org.manage")}
            initial={{ name: row.name, website: row.website ?? "", timezone: row.timezone }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
