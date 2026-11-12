import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { AuthHeading } from "@/features/auth/components/auth-heading";

export const metadata: Metadata = { title: "Link problem" };

const REASONS: Record<string, string> = {
  otp_expired: "This link has expired. Links work once and only for a limited time.",
  flow_state_expired: "This link has expired. Request a new one.",
  bad_code_verifier: "Open the link in the same browser you used to request it.",
  invalid_link: "This link isn't valid. It may already have been used.",
};

async function Reason({ searchParams }: { searchParams: PageProps<"/auth/error">["searchParams"] }) {
  const { reason } = await searchParams;
  const key = typeof reason === "string" ? reason : "invalid_link";
  return <p className="text-sm text-muted-foreground">{REASONS[key] ?? REASONS.invalid_link}</p>;
}

export default function AuthErrorPage({ searchParams }: PageProps<"/auth/error">) {
  return (
    <>
      <AuthHeading title="That link didn't work" />
      <Suspense fallback={null}>
        <Reason searchParams={searchParams} />
      </Suspense>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href="/login" className={buttonVariants({ size: "lg" })}>
          Sign in
        </Link>
        <Link href="/forgot-password" className={buttonVariants({ size: "lg", variant: "outline" })}>
          Reset password
        </Link>
      </div>
    </>
  );
}
