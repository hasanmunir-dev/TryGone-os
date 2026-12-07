import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionButton } from "@/components/forms/action-button";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { FormDialog, type FieldSpec } from "@/components/forms/form-dialog";
import { PillFilter } from "@/components/filters/controls";
import { ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { deleteSprint, saveSprint, setSprintStatus } from "@/features/projects/actions";
import { getProject, getProjectTasks, getSprints } from "@/features/projects/queries";
import { formatDate } from "@/lib/format";
import { choiceParam, pageParam, paginate } from "@/lib/list-params";

export const metadata: Metadata = { title: "Sprints" };

type Props = PageProps<"/o/[orgSlug]/projects/[projectKey]/sprints">;

export default function SprintsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Sprints params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const fields: FieldSpec[] = [
  { name: "name", label: "Name", required: true, maxLength: 80, placeholder: "Sprint 1" },
  { name: "goal", label: "Goal (optional)", type: "textarea", maxLength: 500 },
  { name: "startsOn", label: "Starts", type: "date", required: true },
  { name: "endsOn", label: "Ends", type: "date", required: true },
];

async function Sprints({ params, searchParams }: Props) {
  const [{ orgSlug, projectKey }, query] = await Promise.all([params, searchParams]);
  const { org, project, canManage } = await getProject(orgSlug, projectKey);
  if (org.isExternal) notFound();
  const [sprints, tasks] = await Promise.all([getSprints(project.id), getProjectTasks(project.id)]);
  const ids = { projectId: project.id, organizationId: project.organization_id };
  const status = choiceParam(query, "status", ["planned", "active", "completed"]);
  const page = paginate(
    sprints.filter((s) => !status || s.status === status),
    pageParam(query),
    10,
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Plan a few weeks of work. Put tasks in a sprint from the task page, then filter the board by it.
        </p>
        {canManage ? (
          <FormDialog
            label="New sprint"
            icon={<PlusIcon />}
            title="New sprint"
            fields={fields}
            action={saveSprint.bind(null, ids)}
            submitLabel="Create sprint"
          />
        ) : null}
      </div>

      {sprints.length ? (
        <ListArea>
          <PillFilter
            name="status"
            label="Filter by status"
            value={status ?? ""}
            options={[
              { value: "", label: "All" },
              { value: "planned", label: "Planned" },
              { value: "active", label: "Active" },
              { value: "completed", label: "Completed" },
            ]}
          />
          <Results>
        {page.total ? null : <NoMatches />}
        <ul className="space-y-3">
          {page.rows.map((s) => {
            const mine = tasks.filter((t) => t.sprint_id === s.id && !t.parent_id);
            const done = mine.filter((t) => t.completed_at).length;
            return (
              <li key={s.id} className="space-y-2 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-xl">{s.name}</h2>
                  <Badge variant={s.status === "active" ? "default" : "outline"} className="capitalize">
                    {s.status}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(s.starts_on)} to {formatDate(s.ends_on)}
                  </span>
                  {canManage ? (
                    <span className="ml-auto flex flex-wrap gap-1">
                      {s.status === "planned" ? (
                        <ActionButton size="xs" action={setSprintStatus.bind(null, { sprintId: s.id, status: "active" })}>
                          Start
                        </ActionButton>
                      ) : null}
                      {s.status === "active" ? (
                        <ConfirmButton
                          size="xs"
                          title={`Complete ${s.name}?`}
                          description="Unfinished tasks go back to the backlog."
                          confirmLabel="Complete sprint"
                          action={setSprintStatus.bind(null, { sprintId: s.id, status: "completed" })}
                        >
                          Complete
                        </ConfirmButton>
                      ) : null}
                      <FormDialog
                        label="Edit"
                        size="xs"
                        variant="outline"
                        title={`Edit ${s.name}`}
                        fields={fields}
                        initial={{ name: s.name, goal: s.goal ?? "", startsOn: s.starts_on, endsOn: s.ends_on }}
                        action={saveSprint.bind(null, { ...ids, sprintId: s.id })}
                      />
                      <ConfirmButton
                        size="xs"
                        variant="ghost"
                        title={`Delete ${s.name}?`}
                        description="Its tasks stay in the project, in the backlog."
                        confirmLabel="Delete"
                        action={deleteSprint.bind(null, { sprintId: s.id })}
                      >
                        Delete
                      </ConfirmButton>
                    </span>
                  ) : null}
                </div>
                {s.goal ? <p className="text-sm whitespace-pre-wrap">{s.goal}</p> : null}
                <p className="text-xs text-muted-foreground">
                  {mine.length ? `${done} of ${mine.length} tasks done` : "No tasks yet"}
                </p>
              </li>
            );
          })}
        </ul>
            <Pagination {...page} />
          </Results>
        </ListArea>
      ) : (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No sprints yet.</p>
      )}
    </div>
  );
}
