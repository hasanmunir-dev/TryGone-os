import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { saveManagerAssessment, saveSelfAssessment, setReviewStatus } from "@/features/hr/actions";
import { label, REVIEW_STATUSES, type ReviewStatus } from "@/features/hr/meta";
import { getHrContext, getReviews } from "@/features/hr/queries";
import { getNames } from "@/features/members/directory";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Review" };

type Props = PageProps<"/o/[orgSlug]/hr/reviews/[reviewId]">;

export default function ReviewPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Review params={params} />
    </Suspense>
  );
}

/** The next step the reviewer can take from each state. */
const NEXT: Partial<Record<ReviewStatus, { status: ReviewStatus; label: string }>> = {
  draft: { status: "self_review", label: "Ask for a self review" },
  self_review: { status: "manager_review", label: "Start my assessment" },
  manager_review: { status: "shared", label: "Share with the employee" },
  shared: { status: "closed", label: "Close review" },
};

async function Review({ params }: Pick<Props, "params">) {
  const { orgSlug, reviewId } = await params;
  const { org, user } = await getHrContext(orgSlug);
  // Row policies decide whether this person may see it at this stage.
  const review = (await getReviews(org.id)).find((r) => r.id === reviewId);
  if (!review) notFound();
  const names = await getNames([review.reviewee_id, review.reviewer_id]);
  const status = review.status as ReviewStatus;
  const isReviewee = review.reviewee_id === user.id;
  const isReviewer = !isReviewee && (review.reviewer_id === user.id || can(org, "performance.manage"));
  const next = NEXT[status];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/o/${org.slug}/hr/reviews`} className="text-sm text-muted-foreground hover:text-foreground">
        ← Reviews
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl">
            {names.get(review.reviewee_id)} · {review.cycle}
          </h2>
          <p className="text-sm text-muted-foreground">Reviewed by {names.get(review.reviewer_id)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{label(REVIEW_STATUSES, status)}</Badge>
          {isReviewer && next ? (
            <ActionButton size="sm" action={setReviewStatus.bind(null, { reviewId: review.id, status: next.status })}>
              {next.label}
            </ActionButton>
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-serif text-xl font-normal">Self review</CardTitle>
          {isReviewee && status === "self_review" ? (
            <FormDialog
              label={review.self_assessment ? "Edit" : "Write"}
              size="sm"
              title="Your self review"
              description="What went well, what was hard, and what you want next."
              fields={[{ name: "selfAssessment", label: "Self review", type: "textarea", required: true }]}
              initial={{ selfAssessment: review.self_assessment ?? "" }}
              action={saveSelfAssessment.bind(null, { reviewId: review.id })}
            />
          ) : null}
        </CardHeader>
        <CardContent>
          <p className="text-sm whitespace-pre-wrap">
            {review.self_assessment ?? <span className="text-muted-foreground">Not written yet.</span>}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="font-serif text-xl font-normal">Reviewer&apos;s assessment</CardTitle>
            <CardDescription>The employee sees it once the review is shared.</CardDescription>
          </div>
          {isReviewer && status === "manager_review" ? (
            <FormDialog
              label={review.manager_assessment ? "Edit" : "Write"}
              size="sm"
              title="Assessment"
              fields={[
                { name: "assessment", label: "Assessment", type: "textarea" },
                { name: "rating", label: "Rating (1 to 5)", type: "number", step: "0.5" },
              ]}
              initial={{
                assessment: review.manager_assessment ?? "",
                rating: review.rating === null ? "" : String(review.rating),
              }}
              action={saveManagerAssessment.bind(null, { reviewId: review.id })}
            />
          ) : null}
        </CardHeader>
        <CardContent className="space-y-2">
          {review.rating !== null ? <p className="font-serif text-2xl">{Number(review.rating)} / 5</p> : null}
          <p className="text-sm whitespace-pre-wrap">
            {review.manager_assessment ?? <span className="text-muted-foreground">Not shared yet.</span>}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
