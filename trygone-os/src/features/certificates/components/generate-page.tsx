import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NoAccess } from "@/components/shell/page-header";
import { getOrganizationProfile } from "@/lib/data/organization";
import { orgLogoUrl } from "@/lib/org-logo";
import { can } from "@/lib/permissions/keys";
import { driveConfigured } from "../drive";
import { certificateRecipients, letterRecipients } from "../recipients";
import { SECTIONS, type SectionKey } from "../sections";
import { getTemplate, getTemplates } from "../template-queries";
import { today } from "../today";
import { CertificateGenerator } from "./generator";

type Query = { template?: string | string[]; people?: string | string[] };

/** The generator for certificates or letters. */
export async function GeneratePage({ orgSlug, section, query }: { orgSlug: string; section: SectionKey; query: Query }) {
  const { types, issue, manageTemplates } = SECTIONS[section];
  const { org, profile } = await getOrganizationProfile(orgSlug);
  if (!can(org, issue)) return <NoAccess permission={issue} />;

  const templates = await getTemplates(org.id, types);
  const chosen = templates.find((t) => t.id === query.template) ?? templates[0];
  const template = chosen ? await getTemplate(org.id, chosen.id) : null;
  if (!template) {
    return <NoTemplate orgSlug={org.slug} section={section} canAdd={manageTemplates.some((p) => can(org, p))} />;
  }

  const people = section === "letters" ? await letterRecipients(org.id) : await certificateRecipients(org.id);
  const known = new Set(people.map((p) => p.userId));
  const requested = typeof query.people === "string" ? query.people.split(",") : [];

  return (
    <CertificateGenerator
      // Another template or starting selection starts the form afresh.
      key={`${template.id}:${requested.join(",")}`}
      section={section}
      orgSlug={org.slug}
      templates={templates.map((t) => ({ id: t.id, name: t.name }))}
      template={template}
      organizationId={org.id}
      organization={{ name: org.name, website: profile.website, today: today(profile.timezone) }}
      orgLogo={org.logoPath ? orgLogoUrl(org.logoPath) : null}
      people={people}
      initialSelected={requested.filter((id) => known.has(id))}
      driveReady={driveConfigured()}
    />
  );
}

function NoTemplate({ orgSlug, section, canAdd }: { orgSlug: string; section: SectionKey; canAdd: boolean }) {
  const { noun } = SECTIONS[section];
  return (
    <Card className="max-w-xl">
      <CardContent className="space-y-3">
        <h2 className="font-serif text-xl">No {noun} template yet</h2>
        <p className="text-sm text-muted-foreground">
          {canAdd
            ? `Add your organization's ${noun} design once. After that you can generate from it whenever you need.`
            : `Ask an owner or administrator to add your organization's ${noun} design.`}
        </p>
        {canAdd ? (
          <Link href={`/o/${orgSlug}/${section}/templates/add`} className={buttonVariants()}>
            Add template
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
