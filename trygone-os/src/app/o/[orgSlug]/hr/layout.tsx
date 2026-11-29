import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { HrTabs } from "@/features/hr/components/hr-tabs";
import { getHrContext } from "@/features/hr/queries";

// Tabs are for display only: each page checks access itself.

export default function HrLayout({ children, params }: LayoutProps<"/o/[orgSlug]/hr">) {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="HR" description="Attendance, leave, employee records and reviews." />
      <Suspense fallback={<Skeleton className="mb-5 h-10 w-full" />}>
        <Tabs params={params} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>{children}</Suspense>
    </div>
  );
}

async function Tabs({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const hr = await getHrContext(orgSlug);
  const base = `/o/${hr.org.slug}/hr`;
  return (
    <HrTabs
      tabs={[
        { href: base, label: "My HR", exact: true },
        { href: `${base}/leave`, label: "Leave" },
        ...(hr.canViewTeamAttendance ? [{ href: `${base}/attendance`, label: "Attendance" }] : []),
        ...(hr.canViewEmployees ? [{ href: `${base}/employees`, label: "Employees" }] : []),
        { href: `${base}/reviews`, label: "Reviews" },
        ...(hr.canManageHr ? [{ href: `${base}/settings`, label: "Settings" }] : []),
      ]}
    />
  );
}
