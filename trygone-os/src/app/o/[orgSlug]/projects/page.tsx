import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FolderKanbanIcon, LockIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { NewProjectDialog } from "@/features/projects/components/new-project-dialog";
import { PROJECT_STATUSES } from "@/features/projects/meta";
import { getProjects } from "@/features/projects/queries";
import { getOrganization } from "@/lib/auth/dal";
import { CARD_PAGE_SIZE, choiceParam, matches, pageParam, paginate, textParam } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage({ params, searchParams }: PageProps<"/o/[orgSlug]/projects">) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Projects params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Projects({ params, searchParams }: PageProps<"/o/[orgSlug]/projects">) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const org = await getOrganization(orgSlug);
  const projects = await getProjects(org.id);
  const canCreate = can(org, "projects.create");
  const q = textParam(query, "q");
  const status = choiceParam(query, "status", Object.keys(PROJECT_STATUSES));
  const page = paginate(
    projects.filter((p) => matches(q, p.name, p.key, p.description) && (!status || p.status === status)),
    pageParam(query),
    CARD_PAGE_SIZE,
  );

  return (
    <>
      <PageHeader
        title="Projects"
        description={org.isExternal ? "The projects you're part of." : "Plan work, assign it and follow it to done."}
        actions={canCreate ? <NewProjectDialog orgSlug={org.slug} /> : undefined}
      />
      {projects.length ? (
        <ListArea>
          <FilterBar>
            <SearchFilter value={q} label="Search projects" />
            <SelectFilter
              name="status"
              label="Filter by status"
              value={status ?? ""}
              options={[
                { value: "", label: "Any status" },
                ...Object.entries(PROJECT_STATUSES).map(([value, label]) => ({ value, label })),
              ]}
            />
          </FilterBar>
          <Results>
        {page.total ? null : <NoMatches />}
        <ul className="grid gap-4 sm:grid-cols-2">
          {page.rows.map((p) => (
            <li key={p.id}>
              <Link
                href={`/o/${org.slug}/projects/${p.key}`}
                className="flex h-full flex-col gap-3 rounded-xl border bg-card p-5 transition-colors hover:border-primary/50"
              >
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{p.key}</Badge>
                  {p.visibility === "private" ? <LockIcon className="size-3.5 text-muted-foreground" aria-label="Private" /> : null}
                  {p.status !== "active" ? <Badge variant="outline">{PROJECT_STATUSES[p.status]}</Badge> : null}
                </div>
                <h2 className="font-serif text-2xl">{p.name}</h2>
                {p.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{p.description}</p> : null}
                <div className="mt-auto space-y-1.5 pt-2">
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${p.totalTasks ? (p.doneTasks / p.totalTasks) * 100 : 0}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {p.totalTasks ? `${p.doneTasks} of ${p.totalTasks} tasks done` : "No tasks yet"}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
            <Pagination {...page} />
          </Results>
        </ListArea>
      ) : (
        <div className="rounded-xl border bg-card p-10 text-center">
          <FolderKanbanIcon className="mx-auto mb-3 size-6 text-muted-foreground" />
          <h2 className="font-serif text-2xl">No projects yet</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {canCreate ? "Create one to start tracking work." : "You'll see projects here once you're added to one."}
          </p>
        </div>
      )}
    </>
  );
}
