import type { Metadata } from "next";
import { Suspense } from "react";
import { BadgeCheckIcon, CircleAlertIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { DownloadButtons } from "@/features/certificates/components/download-buttons";
import { VerifyForm } from "@/features/certificates/components/verify-form";
import { certificateFileName } from "@/features/certificates/fields";
import { verifyCertificate, type Verification } from "@/features/certificates/verify";
import { Eyebrow } from "@/features/marketing/content";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "Verify a certificate",
  description: "Check that a certificate is genuine by its certificate ID, and view or download it.",
  // Results name people, so they stay out of search engines.
  robots: { index: false, follow: true },
};

type Props = PageProps<"/verify">;

export default function VerifyPage({ searchParams }: Props) {
  return (
    <section className="container-page section-y space-y-8">
      <div className="max-w-2xl space-y-3">
        <Eyebrow>Certificate verification</Eyebrow>
        <h1 className="text-title">Verify a certificate</h1>
        <p className="text-muted-foreground">Enter the certificate ID printed on the certificate.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-10 max-w-lg" />}>
        <Lookup searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Lookup({ searchParams }: Pick<Props, "searchParams">) {
  const { code } = await searchParams;
  const entered = typeof code === "string" ? code.slice(0, 40) : "";
  const certificate = entered ? await verifyCertificate(entered) : null;

  return (
    <div className="space-y-8">
      {/* Keyed so the box shows the ID of the result below it. */}
      <VerifyForm key={entered} defaultValue={entered} />
      <div aria-live="polite">
        {certificate ? (
          <Result certificate={certificate} />
        ) : entered ? (
          <Notice title="No certificate has that ID">Check it against the certificate and try again.</Notice>
        ) : null}
      </div>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex max-w-2xl gap-3 rounded-xl border border-destructive/40 bg-card p-5">
      <CircleAlertIcon className="size-5 shrink-0 text-destructive" aria-hidden />
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

function Result({ certificate }: { certificate: Verification }) {
  const valid = certificate.status === "valid";
  const details: [string, string | null][] = [
    ["Awarded to", certificate.recipient_name],
    ["Certificate", certificate.title],
    ["Program", certificate.program_title],
    ["Issued by", certificate.organization_name],
    ["Date of completion", certificate.completion_date],
    ["Issued on", formatDate(certificate.issued_at)],
    ["Certificate ID", certificate.verification_code],
  ];

  return (
    <div className="space-y-6">
      {valid ? (
        <div className="flex max-w-2xl gap-3 rounded-xl border border-primary/40 bg-card p-5">
          <BadgeCheckIcon className="size-5 shrink-0 text-primary" aria-hidden />
          <div>
            <h2 className="font-medium">This certificate is genuine and valid</h2>
            <p className="text-sm text-muted-foreground">It was issued by {certificate.organization_name}.</p>
          </div>
        </div>
      ) : (
        <Notice title={certificate.status === "revoked" ? "This certificate was revoked" : "This certificate has expired"}>
          It was issued by {certificate.organization_name} but is no longer valid.
        </Notice>
      )}
      <dl className="grid max-w-3xl gap-4 sm:grid-cols-2">
        {details.map(([term, value]) =>
          value ? (
            <div key={term}>
              <dt className="text-xs text-muted-foreground">{term}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {certificate.file_id ? (
        <div className="max-w-4xl space-y-3">
          {/* The file comes from Google Drive through our own route, already at its final size. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/certificates/${certificate.verification_code}/file`}
            alt={`${certificate.title} awarded to ${certificate.recipient_name}`}
            className="h-auto w-full rounded-lg border bg-card"
          />
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Download</span>
            <DownloadButtons
              size="sm"
              code={certificate.verification_code}
              fileName={certificateFileName(certificate.recipient_name, null, certificate.verification_code)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
