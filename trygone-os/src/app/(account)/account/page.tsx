import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "@/features/account/components/profile-form";

export const metadata: Metadata = { title: "Profile" };

export default function AccountPage() {
  return (
    <>
      <h1 className="mb-1 font-serif text-3xl">Profile</h1>
      <p className="mb-8 text-sm text-muted-foreground">Visible to people in organizations you belong to.</p>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Profile />
      </Suspense>
    </>
  );
}

async function Profile() {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("full_name, display_name, headline, phone, timezone")
    .eq("id", user.id)
    .single();

  return (
    <div className="space-y-10">
      <ProfileForm
        userId={user.id}
        initial={{
          full_name: data?.full_name ?? "",
          display_name: data?.display_name ?? "",
          headline: data?.headline ?? "",
          phone: data?.phone ?? "",
          timezone: data?.timezone ?? "UTC",
        }}
      />
      <section className="border-t pt-8">
        <h2 className="font-serif text-xl">Sign-in</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Signed in as <span className="font-medium text-foreground">{user.email}</span>.{" "}
          <Link href="/forgot-password" className="text-primary underline-offset-4 hover:underline">
            Change password
          </Link>
        </p>
      </section>
    </div>
  );
}
