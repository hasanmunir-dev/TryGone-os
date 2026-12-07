import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { LeaveTable } from "@/features/hr/components/leave-table";
import { getHrContext, getLeaveRequestPage, getLeaveTypes } from "@/features/hr/queries";
import { getDirectory, getNames } from "@/features/members/directory";
import { choiceParam, idParam, pageParam } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Leave" };

type Props = PageProps<"/o/[orgSlug]/hr/leave">;

export default function LeavePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Leave params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const DECIDED = ["approved", "rejected", "cancelled"] as const;

async function Leave({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const { org, user } = await getHrContext(orgSlug);
  const person = idParam(query, "person");
  const typeId = idParam(query, "type");
  const status = choiceParam(query, "status", DECIDED);
  const filter = { userId: person, typeId };
  const [pending, history, types, directory] = await Promise.all([
    getLeaveRequestPage(org.id, { ...filter, statuses: ["pending"] }, pageParam(query, "pendingPage"), 10),
    getLeaveRequestPage(org.id, { ...filter, statuses: status ? [status] : [...DECIDED] }, pageParam(query)),
    getLeaveTypes(org.id),
    getDirectory(org.id),
  ]);
  const names = await getNames([...pending.rows, ...history.rows].map((r) => r.user_id));
  const typeNames = new Map(types.map((t) => [t.id, t.name]));
  const canDecide = can(org, "leave.approve");
  const table = { typeNames, names, currentUserId: user.id, canDecide };
  const bothPages = ["page", "pendingPage"];
  const filtered = Boolean(person || typeId);

  return (
    <ListArea className="space-y-6">
      <FilterBar>
        <SelectFilter
          name="person"
          label="Filter by person"
          resets={bothPages}
          value={person ?? ""}
          options={[
            { value: "", label: "Everyone" },
            ...directory.filter((p) => !p.isExternal).map((p) => ({ value: p.userId, label: p.name })),
          ]}
        />
        <SelectFilter
          name="type"
          label="Filter by leave type"
          resets={bothPages}
          value={typeId ?? ""}
          options={[{ value: "", label: "All leave types" }, ...types.map((t) => ({ value: t.id, label: t.name }))]}
        />
      </FilterBar>
      <Results className="space-y-6">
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
            <LeaveTable {...table} requests={pending.rows} empty={filtered ? "Nothing matches these filters." : "Nothing is waiting."} />
            <Pagination {...pending} param="pendingPage" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="font-serif text-xl font-normal">History</CardTitle>
            <SelectFilter
              name="status"
              label="Filter history by status"
              value={status ?? ""}
              options={[
                { value: "", label: "Any decision" },
                { value: "approved", label: "Approved" },
                { value: "rejected", label: "Rejected" },
                { value: "cancelled", label: "Cancelled" },
              ]}
            />
          </CardHeader>
          <CardContent>
            <LeaveTable
              {...table}
              requests={history.rows}
              empty={filtered || status ? "Nothing matches these filters." : "No decided requests yet."}
            />
            <Pagination {...history} />
          </CardContent>
        </Card>
      </Results>
    </ListArea>
  );
}
