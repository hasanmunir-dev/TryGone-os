import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { FormDialog } from "@/components/forms/form-dialog";
import { createReview } from "@/features/hr/actions";
import { label, REVIEW_STATUSES } from "@/features/hr/meta";
import { getHrContext, getReviews } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Reviews" };

type Props = PageProps<"/o/[orgSlug]/hr/reviews">;

export default function ReviewsPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Reviews params={params} />
    </Suspense>
  );
}

async function Reviews({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  const { org, user, reportIds } = await getHrContext(orgSlug);
  const [reviews, directory] = await Promise.all([getReviews(org.id), getDirectory(org.id)]);
  const names = new Map(directory.map((p) => [p.userId, p.name]));
  const manageAll = can(org, "performance.manage");
  const staff = directory.filter((p) => !p.isExternal);
  const reviewees = staff.filter((p) => (manageAll || reportIds.includes(p.userId)) && p.userId !== user.id);
  const reviewers = manageAll ? staff : staff.filter((p) => p.userId === user.id);
  const asOption = (p: { userId: string; name: string }) => ({ value: p.userId, label: p.name });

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
        <ul className="divide-y rounded-lg border bg-card">
          {reviews.map((r) => (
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
      ) : (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          No reviews to show. Yours appear here when a self review is requested or your review is shared.
        </p>
      )}
    </div>
  );
}
