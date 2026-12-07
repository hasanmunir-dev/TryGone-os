import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { FormDialog } from "@/components/forms/form-dialog";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { createReview } from "@/features/hr/actions";
import { label, REVIEW_STATUSES } from "@/features/hr/meta";
import { getHrContext, getReviews } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { choiceParam, matches, pageParam, paginate, textParam } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Reviews" };

type Props = PageProps<"/o/[orgSlug]/hr/reviews">;

export default function ReviewsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Reviews params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Reviews({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const { org, user, reportIds } = await getHrContext(orgSlug);
  const [reviews, directory] = await Promise.all([getReviews(org.id), getDirectory(org.id)]);
  const names = new Map(directory.map((p) => [p.userId, p.name]));
  const manageAll = can(org, "performance.manage");
  const staff = directory.filter((p) => !p.isExternal);
  const reviewees = staff.filter((p) => (manageAll || reportIds.includes(p.userId)) && p.userId !== user.id);
  const reviewers = manageAll ? staff : staff.filter((p) => p.userId === user.id);
  const asOption = (p: { userId: string; name: string }) => ({ value: p.userId, label: p.name });
  const q = textParam(query, "q");
  const status = choiceParam(query, "status", Object.keys(REVIEW_STATUSES));
  const cycles = [...new Set(reviews.map((r) => r.cycle))].sort().reverse();
  const cycle = choiceParam(query, "cycle", cycles);
  const page = paginate(
    reviews.filter(
      (r) =>
        matches(q, names.get(r.reviewee_id), names.get(r.reviewer_id)) &&
        (!status || r.status === status) &&
        (!cycle || r.cycle === cycle),
    ),
    pageParam(query),
  );

  return (
    <div className="space-y-4">
      {reviewees.length ? (
        <div className="flex justify-end">
          <FormDialog
            label="Start a review"
            icon={<PlusIcon />}
            title="Start a performance review"
            description="The employee is asked to write a self review first."
            fields={[
              { name: "revieweeId", label: "Employee", type: "select", options: reviewees.map(asOption) },
              { name: "reviewerId", label: "Reviewer", type: "select", options: reviewers.map(asOption) },
              { name: "cycle", label: "Cycle", required: true, maxLength: 40, placeholder: "2026-H2" },
            ]}
            action={createReview.bind(null, { orgSlug: org.slug })}
            submitLabel="Start"
            navigate
          />
        </div>
      ) : null}
      {reviews.length ? (
        <ListArea>
          <FilterBar>
            <SearchFilter value={q} label="Search by person" />
            <SelectFilter
              name="status"
              label="Filter by status"
              value={status ?? ""}
              options={[{ value: "", label: "Any status" }, ...Object.entries(REVIEW_STATUSES).map(([value, text]) => ({ value, label: text }))]}
            />
            <SelectFilter
              name="cycle"
              label="Filter by cycle"
              value={cycle ?? ""}
              options={[{ value: "", label: "All cycles" }, ...cycles.map((c) => ({ value: c, label: c }))]}
            />
          </FilterBar>
          <Results>
        {page.total ? null : <NoMatches />}
        <ul className="divide-y rounded-lg border bg-card empty:hidden">
          {page.rows.map((r) => (
            <li key={r.id}>
              <Link href={`/o/${org.slug}/hr/reviews/${r.id}`} className="flex flex-wrap items-center gap-3 p-3 hover:bg-muted">
                <span className="min-w-40 flex-1">
                  <span className="block text-sm font-medium">{names.get(r.reviewee_id) ?? "Former member"}</span>
                  <span className="text-xs text-muted-foreground">
                    {r.cycle} · reviewed by {names.get(r.reviewer_id) ?? "a former member"}
                  </span>
                </span>
                {r.rating !== null ? <span className="text-sm">{Number(r.rating)} / 5</span> : null}
                <Badge variant="secondary">{label(REVIEW_STATUSES, r.status)}</Badge>
              </Link>
            </li>
          ))}
        </ul>
            <Pagination {...page} />
          </Results>
        </ListArea>
      ) : (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          No reviews to show. Yours appear here when a self review is requested or your review is shared.
        </p>
      )}
    </div>
  );
}
