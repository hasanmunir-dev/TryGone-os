import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser, getMyOrganizations } from "@/lib/auth/dal";
import { publicEnv } from "@/lib/env";
import { getPlatformAdmin } from "@/lib/platform/admin";
import { CreateOrganizationForm } from "@/features/organizations/components/create-organization-form";
import { UserMenu } from "@/components/shell/user-menu";

export const metadata: Metadata = { title: "Your organizations" };

async function Onboarding() {
  const user = await getCurrentUser();
  const [orgs, superAdmin] = await Promise.all([getMyOrganizations(), getPlatformAdmin()]);
  const appHost = new URL(publicEnv.appUrl).host;
  const mine = orgs.length ? (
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
  ) : null;

  // Only TryGone creates organizations; everyone else joins by invitation.
  if (!superAdmin) {
    return (
      <>
        <div className="space-y-2">
          <h1 className="font-serif text-3xl">{orgs.length ? "Your organizations" : "No organization yet"}</h1>
          <p className="text-sm text-muted-foreground">
            Ask your administrator to invite <span className="font-medium text-foreground">{user.email}</span>, then open
            the link in the invitation email.
          </p>
        </div>
        {mine}
      </>
    );
  }

  return (
    <>
      <div className="mb-8 space-y-2">
        <p className="font-hand text-xl text-accent-foreground">
          {orgs.length ? "Another one?" : `Welcome${user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}`}
        </p>
        <h1 className="font-serif text-3xl">Create an organization</h1>
        <p className="text-sm text-muted-foreground">
          An organization is your team&apos;s workspace: members, roles, projects and programs live inside it.{" "}
          {orgs.length
            ? `You already belong to ${orgs[0].name}, so you won't join this one: you'll open it as super admin.`
            : "You'll be its owner."}
        </p>
      </div>
      <CreateOrganizationForm askName={!user.fullName} appHost={appHost} />
      <p className="mt-8 text-sm text-muted-foreground">
        To hand it over, invite the customer from People with the Owner role.
      </p>
      {mine}
    </>
  );
}

export default function OnboardingPage() {
  return (
    <div className="min-h-svh">
      <header className="flex h-14 items-center justify-between border-b px-4 sm:px-6">
        <Link href="/app">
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
