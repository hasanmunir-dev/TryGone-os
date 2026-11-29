import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LeaveTable } from "@/features/hr/components/leave-table";
import { getHrContext, getLeaveRequests, getLeaveTypes } from "@/features/hr/queries";
import { getNames } from "@/features/members/directory";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Leave" };

type Props = PageProps<"/o/[orgSlug]/hr/leave">;

export default function LeavePage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Leave params={params} />
    </Suspense>
  );
}

async function Leave({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  const { org, user } = await getHrContext(orgSlug);
  const [requests, types] = await Promise.all([getLeaveRequests(org.id), getLeaveTypes(org.id)]);
  const names = await getNames(requests.map((r) => r.user_id));
  const typeNames = new Map(types.map((t) => [t.id, t.name]));
  const canDecide = can(org, "leave.approve");
  const pending = requests.filter((r) => r.status === "pending");
  const table = { typeNames, names, currentUserId: user.id, canDecide };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Waiting for a decision</CardTitle>
          <CardDescription>
            {canDecide
              ? "Nobody can decide their own request."
              : "You can see your own requests and those of people who report to you."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LeaveTable {...table} requests={pending} empty="Nothing is waiting." />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">History</CardTitle>
        </CardHeader>
        <CardContent>
          <LeaveTable {...table} requests={requests.filter((r) => r.status !== "pending")} empty="No decided requests yet." />
        </CardContent>
      </Card>
    </div>
  );
}
