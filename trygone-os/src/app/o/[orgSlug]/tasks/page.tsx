import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { MyTaskList } from "@/features/projects/components/my-tasks";
import { PRIORITIES } from "@/features/projects/meta";
import { getMyTasks } from "@/features/projects/queries";
import { getInternalOrganization } from "@/lib/auth/dal";
import { choiceParam, matches, pageParam, paginate, textParam } from "@/lib/list-params";

export const metadata: Metadata = { title: "My tasks" };

export default function MyTasksPage({ params, searchParams }: PageProps<"/o/[orgSlug]/tasks">) {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="My tasks" description="Open work assigned to you, soonest due first." />
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <Tasks params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const DUE = { overdue: "Overdue", week: "Due in 7 days", none: "No due date" } as const;

async function Tasks({ params, searchParams }: PageProps<"/o/[orgSlug]/tasks">) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const org = await getInternalOrganization(orgSlug); // clients are never assigned work
  const tasks = await getMyTasks(org.id);
  if (!tasks.length) return <MyTaskList orgSlug={org.slug} tasks={tasks} />;

  const q = textParam(query, "q");
  const projects = new Map(tasks.flatMap((t) => (t.projects ? [[t.projects.key, t.projects.name] as const] : [])));
  const project = choiceParam(query, "project", [...projects.keys()]);
  const priority = choiceParam(query, "priority", Object.keys(PRIORITIES));
  const due = choiceParam(query, "due", ["overdue", "week", "none"]);
  const now = new Date().getTime();
  const isDue = (at: string | null) => {
    if (!due) return true;
    if (due === "none") return !at;
    if (!at) return false;
    const left = Date.parse(at) - now;
    return due === "overdue" ? left < 0 : left >= 0 && left <= 7 * 86_400_000;
  };
  const page = paginate(
    tasks.filter(
      (t) =>
        matches(q, `${t.projects?.key}-${t.number} ${t.title}`) &&
        (!project || t.projects?.key === project) &&
        (!priority || t.priority === priority) &&
        isDue(t.due_at),
    ),
    pageParam(query),
  );

  return (
    <ListArea>
      <FilterBar>
        <SearchFilter value={q} label="Search tasks" />
        <SelectFilter
          name="project"
          label="Filter by project"
          value={project ?? ""}
          options={[{ value: "", label: "All projects" }, ...[...projects].map(([value, label]) => ({ value, label }))]}
        />
        <SelectFilter
          name="priority"
          label="Filter by priority"
          value={priority ?? ""}
          options={[
            { value: "", label: "Any priority" },
            ...Object.entries(PRIORITIES).map(([value, p]) => ({ value, label: p.label })),
          ]}
        />
        <SelectFilter
          name="due"
          label="Filter by due date"
          value={due ?? ""}
          options={[{ value: "", label: "Any due date" }, ...Object.entries(DUE).map(([value, label]) => ({ value, label }))]}
        />
      </FilterBar>
      <Results>
        {page.total ? <MyTaskList orgSlug={org.slug} tasks={page.rows} /> : <NoMatches />}
        <Pagination {...page} />
      </Results>
    </ListArea>
  );
}
