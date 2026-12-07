import { notFound } from "next/navigation";
import { NoAccess } from "@/components/shell/page-header";
import { getOrganizationProfile } from "@/lib/data/organization";
import { orgLogoUrl } from "@/lib/org-logo";
import { can } from "@/lib/permissions/keys";
import { SECTIONS, type SectionKey } from "../sections";
import { getTemplate } from "../template-queries";
import { today } from "../today";
import { TemplateEditor } from "./template-editor";

/** What both "add" and "change" template pages show. */
export async function TemplateEditorPage({
  orgSlug,
  section,
  templateId,
}: {
  orgSlug: string;
  section: SectionKey;
  templateId?: string;
}) {
  const { types, manageTemplates } = SECTIONS[section];
  const { org, profile } = await getOrganizationProfile(orgSlug);
  if (!manageTemplates.some((p) => can(org, p))) return <NoAccess permission={manageTemplates[0]} />;
  const template = templateId ? await getTemplate(org.id, templateId) : null;
  // Built-in designs can't be changed.
  if (templateId && (template?.kind !== "html" || !types.includes(template.documentType))) notFound();

  return (
    <TemplateEditor
      key={templateId ?? "new"}
      section={section}
      orgSlug={org.slug}
      organizationId={org.id}
      organization={{ name: org.name, website: profile.website, today: today(profile.timezone) }}
      orgLogo={org.logoPath ? orgLogoUrl(org.logoPath) : null}
      template={template ?? undefined}
    />
  );
}
