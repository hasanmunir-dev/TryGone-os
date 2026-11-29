import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DeleteProjectButton, ProjectSettingsForm } from "@/features/projects/components/project-settings-form";
import { getProject } from "@/features/projects/queries";
import { getTeams } from "@/features/teams/queries";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Project settings" };

type Props = PageProps<"/o/[orgSlug]/projects/[projectKey]/settings">;

export default function ProjectSettingsPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Settings params={params} />
    </Suspense>
  );
}

async function Settings({ params }: Pick<Props, "params">) {
  const { orgSlug, projectKey } = await params;
  const { org, project, canManage } = await getProject(orgSlug, projectKey);
  if (!canManage) notFound();
  const teams = await getTeams(org.id);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <ProjectSettingsForm
            projectId={project.id}
            teams={teams.map((t) => ({ id: t.id, name: t.name }))}
            initial={{
              name: project.name,
              description: project.description ?? "",
              status: project.status,
              visibility: project.visibility,
              teamId: project.team_id ?? "",
            }}
          />
        </CardContent>
      </Card>
      {can(org, "projects.manage_all") ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Delete project</CardTitle>
            <CardDescription>Permanent. Archiving keeps everything.</CardDescription>
          </CardHeader>
          <CardContent>
            <DeleteProjectButton projectId={project.id} name={project.name} backTo={`/o/${org.slug}/projects`} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
