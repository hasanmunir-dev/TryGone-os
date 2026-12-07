import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { TemplateEditorPage } from "@/features/certificates/components/template-editor-page";

export const metadata: Metadata = { title: "Change certificate template" };

type Props = PageProps<"/o/[orgSlug]/certificates/templates/[templateId]">;

export default function ChangeTemplatePage({ params }: Props) {
  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHeader title="Change a template" description="Certificates already issued stay as they are." />
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Editor params={params} />
      </Suspense>
    </div>
  );
}

async function Editor({ params }: Pick<Props, "params">) {
  const { orgSlug, templateId } = await params;
  if (!z.uuid().safeParse(templateId).success) notFound();
  return <TemplateEditorPage orgSlug={orgSlug} section="certificates" templateId={templateId} />;
}
