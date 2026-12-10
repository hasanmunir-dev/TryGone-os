import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { NoAccess, PageHeader } from "@/components/shell/page-header";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { getInternalOrganization } from "@/lib/auth/dal";
import { choiceParam, matches, pageParam, paginate, textParam, type Query } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";
import { removeTemplate } from "../actions";
import { DOCUMENT_TYPES, SECTIONS, type SectionKey } from "../sections";
import { PAGE_SIZES } from "../template-model";
import { getTemplates } from "../template-queries";

/** The organization's certificate or letter designs. */
export async function TemplatesPage({ orgSlug, section, query }: { orgSlug: string; section: SectionKey; query: Query }) {
  const { types, issue, manageTemplates, noun, plural } = SECTIONS[section];
  const org = await getInternalOrganization(orgSlug);
  if (!manageTemplates.some((p) => can(org, p))) return <NoAccess permission={manageTemplates[0]} />;
  const templates = await getTemplates(org.id, types);
  const base = `/o/${org.slug}/${section}`;
  const q = textParam(query, "q");
  const type = choiceParam(query, "type", types);
  const page = paginate(
    templates.filter((t) => matches(q, t.name) && (!type || t.documentType === type)),
    pageParam(query),
  );

  return (
    <>
      <PageHeader
        title={`${noun.charAt(0).toUpperCase()}${noun.slice(1)} templates`}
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
            <ListArea>
              <FilterBar>
                <SearchFilter value={q} label="Search templates" />
                {types.length > 1 ? (
                  <SelectFilter
                    name="type"
                    label="Filter by type"
                    value={type ?? ""}
                    options={[{ value: "", label: "All types" }, ...types.map((t) => ({ value: t, label: DOCUMENT_TYPES[t] }))]}
                  />
                ) : null}
              </FilterBar>
              <Results>
            {page.total ? null : <NoMatches />}
            <ul className="divide-y">
              {page.rows.map((t) => (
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
                      {section === "letters" ? `${DOCUMENT_TYPES[t.documentType]} · ` : ""}
                      {PAGE_SIZES[t.pageSize].label}
                      {t.variables.length ? ` · ${t.variables.length} variables` : ""}
                    </p>
                  </div>
                  {can(org, issue) ? (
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
                        description={`No new ${plural} can be generated from it. The ones already issued stay valid.`}
                        confirmLabel="Remove"
                        action={removeTemplate.bind(null, { orgSlug: org.slug, id: t.id, section })}
                      >
                        Remove
                      </ConfirmButton>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
                <Pagination {...page} />
              </Results>
            </ListArea>
          ) : (
            <p className="text-sm text-muted-foreground">
              No templates yet. Add your {noun} design once, then generate from it whenever you need.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
