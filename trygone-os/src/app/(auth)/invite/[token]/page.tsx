import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthHeading } from "@/features/auth/components/auth-heading";
import { switchAccount } from "@/features/invitations/actions";
import { getInvitation } from "@/features/invitations/queries";
import {
  AcceptInvitationForm,
  CreateInvitedAccountForm,
  EmailSignInLinkForm,
} from "@/features/invitations/components/invite-forms";
import { getUserId } from "@/lib/auth/dal";

// The token is in the URL: never send it to another site as a referrer.
export const metadata: Metadata = { title: "Invitation", referrer: "no-referrer", robots: { index: false } };

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full" />}>
      <Invite params={params} />
    </Suspense>
  );
}

async function Invite({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  const [invitation, user] = await Promise.all([
    /^[A-Za-z0-9_-]{20,100}$/.test(token) ? getInvitation(token) : null,
    getUserId(),
  ]);

  if (!invitation || invitation.status !== "pending") {
    return (
      <>
        <AuthHeading
          title="Invitation unavailable"
          description={
            invitation?.status === "expired"
              ? "This invitation has expired. Ask the person who invited you to send a new one."
              : "This link has already been used, was replaced by a newer one, or isn't valid."
          }
        />
        <Link href={user ? "/app" : "/login"} className={buttonVariants({ size: "lg", className: "w-full" })}>
          {user ? "Go to my workspace" : "Sign in"}
        </Link>
      </>
    );
  }

  const heading = (
    <>
      <AuthHeading
        title={`Join ${invitation.organization_name}`}
        description={`${invitation.invited_by_name ?? "Someone"} invited ${invitation.email} as ${invitation.roles.join(", ")}.`}
      />
      {invitation.message ? (
        <blockquote className="mb-5 rounded-lg border bg-card p-3 text-sm text-muted-foreground">
          {invitation.message}
        </blockquote>
      ) : null}
    </>
  );

  if (user) {
    const matches = user.email.toLowerCase() === invitation.email;
    return (
      <>
        {heading}
        {matches ? (
          <AcceptInvitationForm token={token} organizationName={invitation.organization_name} />
        ) : (
          <form action={switchAccount} className="space-y-3">
            <input type="hidden" name="token" value={token} />
            <p className="text-sm text-destructive">
              You&apos;re signed in as {user.email}. Sign out and continue as {invitation.email}.
            </p>
            <Button type="submit" size="lg" className="w-full">
              Sign out and continue
            </Button>
          </form>
        )}
      </>
    );
  }

  return (
    <>
      {heading}
      {invitation.has_account ? (
        <div className="space-y-3">
          <Link href={`/login?next=/invite/${token}`} className={buttonVariants({ size: "lg", className: "w-full" })}>
            Sign in to accept
          </Link>
          <EmailSignInLinkForm token={token} />
        </div>
      ) : (
        <CreateInvitedAccountForm token={token} email={invitation.email} />
      )}
    </>
  );
}
