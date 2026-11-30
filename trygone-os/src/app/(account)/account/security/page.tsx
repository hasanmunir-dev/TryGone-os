import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ChangePasswordForm, SessionButtons } from "@/features/account/components/security-forms";
import { getCurrentUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Security" };

export default function SecurityPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Security />
    </Suspense>
  );
}

async function Security() {
  const user = await getCurrentUser();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Password</CardTitle>
          <CardDescription>
            You sign in as <span className="font-medium text-foreground">{user.email}</span>. An administrator changes email
            addresses.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ChangePasswordForm />
          <p className="text-sm text-muted-foreground">
            Don&apos;t remember it?{" "}
            <Link href="/account/reset-password" className="text-primary underline-offset-4 hover:underline">
              Set a new password
            </Link>
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Sessions</CardTitle>
          <CardDescription>Used a shared or lost device? End its session here.</CardDescription>
        </CardHeader>
        <CardContent>
          <SessionButtons />
        </CardContent>
      </Card>
    </div>
  );
}
