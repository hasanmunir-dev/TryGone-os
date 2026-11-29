import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthHeading } from "@/features/auth/components/auth-heading";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <>
      <AuthHeading title="Sign in" description="Use your password or get a one-time code by email." />
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <LoginForm />
      </Suspense>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Joining needs an invitation. Open the link in your invitation email, or{" "}
        <Link href="/request-access" className="font-medium text-primary underline-offset-4 hover:underline">
          request access for your organization
        </Link>
        .
      </p>
    </>
  );
}
