import { redirect } from "next/navigation";
import { Suspense } from "react";

type Props = PageProps<"/o/[orgSlug]/hr/leave/[requestId]">;

// Notifications link to one request; it lives in the leave list.
export default function LeaveRequestPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <ToList params={params} />
    </Suspense>
  );
}

async function ToList({ params }: Pick<Props, "params">): Promise<null> {
  const { orgSlug } = await params;
  redirect(`/o/${orgSlug}/hr/leave`);
}
