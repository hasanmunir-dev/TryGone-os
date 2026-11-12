import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser, getMyOrganizations } from "@/lib/auth/dal";
import { publicEnv } from "@/lib/env";
import { CreateOrganizationForm } from "@/features/organizations/components/create-organization-form";
import { UserMenu } from "@/components/shell/user-menu";

export const metadata: Metadata = { title: "Set up your workspace" };

async function Onboarding() {
  const user = await getCurrentUser();
  const orgs = await getMyOrganizations();
  const appHost = new URL(publicEnv.appUrl).host;

  return (
    <>
      <div className="mb-8 space-y-2">
        <p className="font-hand text-xl text-accent-foreground">
          {orgs.length ? "Another one?" : `Welcome${user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}`}
        </p>
        <h1 className="font-serif text-3xl">Create an organization</h1>
        <p className="text-sm text-muted-foreground">
          An organization is your team&apos;s workspace: members, roles, projects and programs live inside it. You&apos;ll
          be its owner.
        </p>
      </div>
      <CreateOrganizationForm askName={!user.fullName} appHost={appHost} />
      <p className="mt-8 text-sm text-muted-foreground">
        Joining an existing team? Ask an administrator to invite <span className="font-medium text-foreground">{user.email}</span>.
      </p>
      {orgs.length ? (
        <div className="mt-6 border-t pt-6">
          <p className="mb-2 text-sm text-muted-foreground">Or go back to</p>
          <ul className="space-y-1">
            {orgs.map((o) => (
              <li key={o.id}>
                <Link href={`/o/${o.slug}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                  {o.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

export default function OnboardingPage() {
  return (
    <div className="min-h-svh">
      <header className="flex h-14 items-center justify-between border-b px-4 sm:px-6">
        <Link href="/">
          <Logo />
        </Link>
        <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
          <UserMenu compact />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-md px-4 py-12">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <Onboarding />
        </Suspense>
      </main>
    </div>
  );
}
