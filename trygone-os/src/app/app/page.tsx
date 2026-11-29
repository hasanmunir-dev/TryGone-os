import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getMyOrganizations, getOptionalUser } from "@/lib/auth/dal";
import { showPlatformAdminLink } from "@/lib/platform/admin";
import { LeafMark } from "@/components/brand/logo";

// /app → the signed-in user's workspace, onboarding, or sign-in. "/" is the
// public landing page; the proxy sends signed-in visitors here.

async function Route() {
  const user = await getOptionalUser();
  if (!user) redirect("/login");

  const orgs = await getMyOrganizations();
  if (orgs.length === 0) redirect((await showPlatformAdminLink(user.id)) ? "/admin" : "/onboarding");
  redirect(`/o/${orgs[0].slug}`);
  return null;
}

export default function Home() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <LeafMark className="size-10 animate-pulse text-primary" />
      <Suspense fallback={null}>
        <Route />
      </Suspense>
    </div>
  );
}
