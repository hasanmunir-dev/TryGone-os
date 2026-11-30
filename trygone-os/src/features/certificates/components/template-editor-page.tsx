import { notFound } from "next/navigation";
import { NoAccess } from "@/components/shell/page-header";
import { getOrganizationProfile } from "@/lib/data/organization";
import { orgLogoUrl } from "@/lib/org-logo";
import { can } from "@/lib/permissions/keys";
import { getTemplate } from "../template-queries";
import { today } from "../today";
import { TemplateEditor } from "./template-editor";

/** What both "add" and "change" template pages show. */
export async function TemplateEditorPage({ orgSlug, templateId }: { orgSlug: string; templateId?: string }) {
  const { org, profile } = await getOrganizationProfile(orgSlug);
  if (!can(org, "org.manage")) return <NoAccess permission="org.manage" />;
  const template = templateId ? await getTemplate(org.id, templateId) : null;
  // Built-in designs can't be changed.
  if (templateId && template?.kind !== "html") notFound();

  return (
    <TemplateEditor
      key={templateId ?? "new"}
      orgSlug={org.slug}
      organizationId={org.id}
      organization={{ name: org.name, website: profile.website, today: today(profile.timezone) }}
      orgLogo={org.logoPath ? orgLogoUrl(org.logoPath) : null}
      template={template ?? undefined}
    />
  );
}
