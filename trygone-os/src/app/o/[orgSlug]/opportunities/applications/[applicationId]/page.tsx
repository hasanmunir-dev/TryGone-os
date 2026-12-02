import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLinkIcon } from "lucide-react";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { ApplicationControls } from "@/features/opportunities/components/application-controls";
import { ApplicationStatusBadge, KindBadge } from "@/features/opportunities/components/badges";
import { ResumeActions } from "@/features/opportunities/components/resume-actions";
import { isListingKind, KIND_CONFIG } from "@/features/opportunities/kinds";
import { getApplication, getOpportunitiesContext } from "@/features/opportunities/queries";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Application" };

type Props = PageProps<"/o/[orgSlug]/opportunities/applications/[applicationId]">;

export default function ApplicationPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ApplicationPageContent {...props} />
    </Suspense>
  );
}

async function ApplicationPageContent({ params }: Props) {
  const { orgSlug, applicationId } = await params;
  const ctx = await getOpportunitiesContext(orgSlug);
  if (!ctx.canReview) return <NoAccess permission="opportunities.applications" />;
  if (!z.uuid().safeParse(applicationId).success) notFound();

  const [application, timeZone] = await Promise.all([getApplication(ctx.org.id, applicationId), getViewerTimeZone(ctx.org.id)]);
  if (!application || !application.listing || !isListingKind(application.listing.kind)) notFound();
  const kind = application.listing.kind;
  const config = KIND_CONFIG[kind];
  const answers = application.answers as Record<string, unknown>;
  const base = `/o/${ctx.org.slug}/opportunities`;

  // Answers in the order the form asked them. Anything else sent (older forms) is shown after.
  const known = config.application.filter((f) => !["fullName", "email", "phone", "consent"].includes(f.key));
  const knownKeys = new Set(known.map((f) => f.key));
  const rows = [
    ...known.filter((f) => answers[f.key] != null).map((f) => ({ label: f.label, value: String(answers[f.key]), key: f.key, url: f.type === "url" })),
    ...Object.entries(answers)
      .filter(([k]) => !knownKeys.has(k) && k !== "consent")
      .map(([k, v]) => ({ label: k, value: String(v), key: k, url: false })),
  ].map((r) => {
    const options = config.application.find((f) => f.key === r.key)?.options;
    return { ...r, value: options?.find((o) => o.value === r.value)?.label ?? r.value };
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        <header className="space-y-2">
          <Link href={`${base}/applications`} className="text-sm text-muted-foreground hover:underline">
            ← All {config.people.toLowerCase()}
          </Link>
          <h2 className="font-serif text-3xl">{application.full_name}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <KindBadge kind={kind} />
            <ApplicationStatusBadge kind={kind} status={application.status} />
            <span>
              for{" "}
              {ctx.canManage ? (
                <Link href={`${base}/${application.listing.id}`} className="underline">
                  {application.listing.title}
                </Link>
              ) : (
                application.listing.title
              )}
            </span>
            <span>· {formatDateTime(application.created_at, timeZone)}</span>
          </div>
        </header>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Contact</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Email</dt>
                <dd>
                  <a className="underline" href={`mailto:${application.email}`}>
                    {application.email}
                  </a>
                </dd>
              </div>
              {application.phone ? (
                <div>
                  <dt className="text-muted-foreground">Phone</dt>
                  <dd>{application.phone}</dd>
                </div>
              ) : null}
            </dl>
          </CardContent>
        </Card>

        {rows.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">{config.noun === "registration" ? "Registration" : "Application"}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-4 text-sm">
                {rows.map((r) => (
                  <div key={r.key}>
                    <dt className="text-muted-foreground">{r.label}</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap">
                      {r.url && /^https?:\/\//.test(r.value) ? (
                        <a className="inline-flex items-center gap-1 underline" href={r.value} target="_blank" rel="noopener noreferrer nofollow">
                          {r.value} <ExternalLinkIcon className="size-3" />
                        </a>
                      ) : (
                        r.value
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        ) : null}

        {application.resume_url ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">CV</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm">{application.resume_name ?? "CV"}</p>
              <ResumeActions
                applicationId={application.id}
                name={application.resume_name ?? "cv.pdf"}
                driveUrl={application.resume_url}
              />
            </CardContent>
          </Card>
        ) : config.resume === "required" ? (
          <p className="text-sm text-muted-foreground">No CV was saved with this application.</p>
        ) : null}
      </div>

      <aside>
        <Card>
          <CardContent className="pt-6">
            <ApplicationControls
              orgSlug={ctx.org.slug}
              id={application.id}
              kind={kind}
              status={application.status}
              notes={application.notes ?? ""}
            />
            {application.reviewed_at ? (
              <p className="mt-4 text-xs text-muted-foreground">Last decision {formatDateTime(application.reviewed_at, timeZone)}</p>
            ) : null}
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
