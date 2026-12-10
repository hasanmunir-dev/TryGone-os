import { notFound } from "next/navigation";
import { NoAccess } from "@/components/shell/page-header";
import { getOrganizationProfile } from "@/lib/data/organization";
import { orgLogoUrl } from "@/lib/org-logo";
import { can } from "@/lib/permissions/keys";
import { SECTIONS, type SectionKey } from "../sections";
import { getTemplate } from "../template-queries";
import { today } from "../today";
import { LetterBuilder } from "./letter-builder";
import { TemplateEditor } from "./template-editor";

/** What both "add" and "change" template pages show. */
export async function TemplateEditorPage({
  orgSlug,
  section,
  templateId,
  upload,
}: {
  orgSlug: string;
  section: SectionKey;
  templateId?: string;
  /** Add a letter by uploading an HTML file instead of building it. */
  upload?: boolean;
}) {
  const { types, manageTemplates } = SECTIONS[section];
  const { org, profile } = await getOrganizationProfile(orgSlug);
  if (!manageTemplates.some((p) => can(org, p))) return <NoAccess permission={manageTemplates[0]} />;
  const template = templateId ? await getTemplate(org.id, templateId) : null;
  // Built-in designs can't be changed.
  if (templateId && (template?.kind !== "html" || !types.includes(template.documentType))) notFound();

  const shared = {
    orgSlug: org.slug,
    organizationId: org.id,
    organization: { name: org.name, website: profile.website, today: today(profile.timezone) },
    orgLogo: org.logoPath ? orgLogoUrl(org.logoPath) : null,
    template: template ?? undefined,
  };
  // Letters are built from blocks unless they were uploaded as HTML.
  if (section === "letters" && (template ? template.letter : !upload)) {
    // TryGone's design belongs to TryGone alone.
    return <LetterBuilder key={templateId ?? "new"} {...shared} theme={org.slug === "trygone" ? "trygone" : "plain"} />;
  }
  return <TemplateEditor key={templateId ?? "new"} section={section} {...shared} />;
}
