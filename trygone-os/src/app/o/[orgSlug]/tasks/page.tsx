import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { MyTaskList } from "@/features/projects/components/my-tasks";
import { getMyTasks } from "@/features/projects/queries";
import { getInternalOrganization } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "My tasks" };

export default function MyTasksPage({ params }: PageProps<"/o/[orgSlug]/tasks">) {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="My tasks" description="Open work assigned to you, soonest due first." />
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <Tasks params={params} />
      </Suspense>
    </div>
  );
}

async function Tasks({ params }: { params: PageProps<"/o/[orgSlug]/tasks">["params"] }) {
  const { orgSlug } = await params;
  const org = await getInternalOrganization(orgSlug); // clients are never assigned work
  return <MyTaskList orgSlug={org.slug} tasks={await getMyTasks(org.id)} />;
}
