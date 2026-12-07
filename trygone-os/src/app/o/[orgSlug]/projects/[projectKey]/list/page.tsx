import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { AssigneeStack, DueDate, PriorityLabel, TypeIcon } from "@/features/projects/components/task-bits";
import { PRIORITIES } from "@/features/projects/meta";
import { getProject, getProjectPeople, getProjectTasks, getStatuses } from "@/features/projects/queries";
import { choiceParam, idParam, matches, pageParam, paginate, textParam } from "@/lib/list-params";

export const metadata: Metadata = { title: "Task list" };

type Props = PageProps<"/o/[orgSlug]/projects/[projectKey]/list">;

export default function ListPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <TaskList params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function TaskList({ params, searchParams }: Props) {
  const [{ orgSlug, projectKey }, query] = await Promise.all([params, searchParams]);
  const { org, project } = await getProject(orgSlug, projectKey);
  const [statuses, tasks, people] = await Promise.all([
    getStatuses(project.id),
    getProjectTasks(project.id),
    org.isExternal ? [] : getProjectPeople(project.id),
  ]);
  const statusById = new Map(statuses.map((s) => [s.id, s]));
  const base = `/o/${org.slug}/projects/${project.key}`;
  const q = textParam(query, "q");
  const status = idParam(query, "status");
  const priority = choiceParam(query, "priority", Object.keys(PRIORITIES));
  const assignee = org.isExternal ? undefined : idParam(query, "assignee");

  const byNumber = [...tasks]
    .sort((a, b) => a.number - b.number)
    .filter(
      (t) =>
        matches(q, `${project.key}-${t.number} ${t.title}`) &&
        (!status || t.status_id === status) &&
        (!priority || t.priority === priority) &&
        (!assignee || t.assigneeIds.includes(assignee)),
    );
  // Subtasks follow their parent, when the parent is among the matches.
  const shown = new Set(byNumber.map((t) => t.id));
  const children = Map.groupBy(
    byNumber.filter((t) => t.parent_id && shown.has(t.parent_id)),
    (t) => t.parent_id as string,
  );
  const ordered = byNumber
    .filter((t) => !t.parent_id || !shown.has(t.parent_id))
    .flatMap((t) => [t, ...(children.get(t.id) ?? [])]);
  const page = paginate(ordered, pageParam(query));

  if (!tasks.length) return <p className="text-sm text-muted-foreground">No tasks yet.</p>;

  return (
    <ListArea>
      <FilterBar>
        <SearchFilter value={q} label="Search tasks" />
        <SelectFilter
          name="status"
          label="Filter by status"
          value={status ?? ""}
          options={[{ value: "", label: "Any status" }, ...statuses.map((s) => ({ value: s.id, label: s.name }))]}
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
        {org.isExternal ? null : (
          <SelectFilter
            name="assignee"
            label="Filter by assignee"
            value={assignee ?? ""}
            options={[
              { value: "", label: "Everyone" },
              ...people.filter((p) => !p.isExternal).map((p) => ({ value: p.userId, label: p.name })),
            ]}
          />
        )}
      </FilterBar>
      <Results>
        {page.total ? (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Task</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Priority</TableHead>
            {org.isExternal ? null : <TableHead>Assignees</TableHead>}
            <TableHead>Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {page.rows.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="min-w-64">
                  <Link
                    href={`${base}/tasks/${t.number}`}
                    className={`flex items-center gap-2 hover:underline ${t.parent_id ? "pl-6" : ""}`}
                  >
                    <TypeIcon type={t.type} />
                    <span className="text-xs whitespace-nowrap text-muted-foreground">
                      {project.key}-{t.number}
                    </span>
                    <span className={t.completed_at ? "text-muted-foreground line-through" : undefined}>{t.title}</span>
                  </Link>
                </TableCell>
                <TableCell className="whitespace-nowrap">{statusById.get(t.status_id)?.name}</TableCell>
                <TableCell>
                  <PriorityLabel priority={t.priority} />
                </TableCell>
                {org.isExternal ? null : (
                  <TableCell>
                    <AssigneeStack ids={t.assigneeIds} people={people} />
                  </TableCell>
                )}
                <TableCell>
                  <DueDate dueAt={t.due_at} done={Boolean(t.completed_at)} />
                </TableCell>
              </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
        ) : (
          <NoMatches />
        )}
        <Pagination {...page} />
      </Results>
    </ListArea>
  );
}
