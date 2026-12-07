import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shell/page-header";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { getDirectory } from "@/features/members/directory";
import { getCurrentUser, getInternalOrganization } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { choiceParam, pageParam, textParam, type Query } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";
import { getCertificates } from "../queries";
import { letterRecipients } from "../recipients";
import { DOCUMENT_TYPES, SECTIONS, type SectionKey } from "../sections";
import { CertificateTable } from "./certificate-table";

/** The certificates or letters screen: your own, and all of them for issuers. */
export async function DocumentsPage({ orgSlug, section, query }: { orgSlug: string; section: SectionKey; query: Query }) {
  const { types, issue, manageTemplates, title, noun, plural } = SECTIONS[section];
  const [org, user] = await Promise.all([getInternalOrganization(orgSlug), getCurrentUser()]);
  const issuer = can(org, issue);
  const q = textParam(query, "q");
  const state = choiceParam(query, "state", ["published", "revoked", "unfinished"]);
  const type = choiceParam(query, "type", types);
  const filtered = Boolean(q || state || type);
  const [directory, mine, all, timeZone, linkTo] = await Promise.all([
    getDirectory(org.id),
    getCertificates(org.id, { types, userId: user.id, publishedOnly: true, page: pageParam(query, "minePage"), pageSize: 10 }),
    issuer ? getCertificates(org.id, { types: type ? [type] : types, state, search: q, page: pageParam(query) }) : null,
    getViewerTimeZone(org.id),
    // Current and former members, for linking letters.
    issuer && section === "letters" ? letterRecipients(org.id) : undefined,
  ]);
  const numbers = new Map(directory.map((p) => [p.userId, p.memberNumber]));
  const myNumber = numbers.get(user.id);
  const base = `/o/${org.slug}/${section}`;

  return (
    <>
      <PageHeader
        title={title}
        description={
          issuer
            ? section === "letters"
              ? "Generate offer and experience letters, and look after the ones you issued."
              : "Generate certificates and look after the ones you issued."
            : `${title} issued to you.`
        }
        actions={
          <>
            {manageTemplates.some((p) => can(org, p)) ? (
              <Link href={`${base}/templates`} className={buttonVariants({ variant: "outline" })}>
                Templates
              </Link>
            ) : null}
            {issuer ? (
              <Link href={`${base}/new`} className={buttonVariants()}>
                <PlusIcon data-icon="inline-start" /> Generate {plural}
              </Link>
            ) : null}
          </>
        }
      />
      <div className="space-y-6">
        {org.membershipId ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">My {plural}</CardTitle>
              {myNumber ? <CardDescription>Your ID is {myNumber}.</CardDescription> : null}
            </CardHeader>
            <CardContent className="group/list">
              <Results>
                <CertificateTable orgSlug={org.slug} rows={mine.rows} memberNumbers={numbers} timeZone={timeZone} empty={`You have no ${plural} yet.`} />
              </Results>
              <Pagination {...mine} param="minePage" />
            </CardContent>
          </Card>
        ) : null}
        {all ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">Issued by {org.name}</CardTitle>
              <CardDescription>
                {all.total} {filtered ? "matching" : "in total"}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ListArea>
                <FilterBar>
                  <SearchFilter value={q} label="Search recipient, title or ID" />
                  {types.length > 1 ? (
                    <SelectFilter
                      name="type"
                      label="Filter by type"
                      value={type ?? ""}
                      options={[{ value: "", label: "All types" }, ...types.map((t) => ({ value: t, label: DOCUMENT_TYPES[t] }))]}
                    />
                  ) : null}
                  <SelectFilter
                    name="state"
                    label="Filter by status"
                    value={state ?? ""}
                    options={[
                      { value: "", label: "Any status" },
                      { value: "published", label: "Published" },
                      { value: "revoked", label: "Revoked" },
                      { value: "unfinished", label: "Upload not finished" },
                    ]}
                  />
                </FilterBar>
                <Results>
                  <CertificateTable
                    orgSlug={org.slug}
                    rows={all.rows}
                    memberNumbers={numbers}
                    showRecipient
                    manage
                    timeZone={timeZone}
                    linkTo={linkTo}
                    canInvite={can(org, "members.invite")}
                    empty={filtered ? "Nothing matches these filters." : `No ${noun} has been issued yet.`}
                  />
                  <Pagination {...all} />
                </Results>
              </ListArea>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
