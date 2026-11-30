import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { NoAccess, PageHeader } from "@/components/shell/page-header";
import { removeTemplate } from "@/features/certificates/actions";
import { PAGE_SIZES } from "@/features/certificates/template-model";
import { getTemplates } from "@/features/certificates/template-queries";
import { getInternalOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Certificate templates" };

type Props = PageProps<"/o/[orgSlug]/certificates/templates">;

export default function TemplatesPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Templates params={params} />
      </Suspense>
    </div>
  );
}

async function Templates({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  const org = await getInternalOrganization(orgSlug);
  if (!can(org, "org.manage")) return <NoAccess permission="org.manage" />;
  const templates = await getTemplates(org.id);
  const base = `/o/${org.slug}/certificates`;

  return (
    <>
      <PageHeader
        title="Certificate templates"
        description={`Designs that belong to ${org.name}. No other organization can see or use them.`}
        actions={
          <Link href={`${base}/templates/add`} className={buttonVariants()}>
            <PlusIcon data-icon="inline-start" /> Add template
          </Link>
        }
      />
      <Card>
        <CardContent>
          {templates.length ? (
            <ul className="divide-y">
              {templates.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {t.name}
                      {t.kind === "builtin" ? (
                        <Badge variant="secondary" className="ml-2">
                          Built in
                        </Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {PAGE_SIZES[t.pageSize].label}
                      {t.kind === "html" ? ` · ${t.variables.length} variables` : ""}
                    </p>
                  </div>
                  {can(org, "certificates.issue") ? (
                    <Link href={`${base}/new?template=${t.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      Generate
                    </Link>
                  ) : null}
                  {t.kind === "html" ? (
                    <>
                      <Link href={`${base}/templates/${t.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        Change
                      </Link>
                      <ConfirmButton
                        size="sm"
                        variant="ghost"
                        title={`Remove ${t.name}?`}
                        description="No new certificates can be generated from it. The ones already issued stay valid."
                        confirmLabel="Remove"
                        action={removeTemplate.bind(null, { orgSlug: org.slug, id: t.id })}
                      >
                        Remove
                      </ConfirmButton>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No templates yet. Add your certificate design once, then generate from it whenever you need.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
