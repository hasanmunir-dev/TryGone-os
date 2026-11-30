import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { DesktopNotificationSetting } from "@/features/account/components/device-settings";
import { NotificationPreferences } from "@/features/account/components/notification-preferences";

export const metadata: Metadata = { title: "Notification settings" };

export default function NotificationSettingsPage() {
  return (
    <>
      <h2 className="mb-1 font-serif text-2xl">Notifications</h2>
      <p className="mb-6 text-sm text-muted-foreground">Choose what reaches you in the app and by email. Changes save instantly.</p>
      <div className="mb-8">
        <DesktopNotificationSetting />
      </div>
      <Suspense fallback={<Skeleton className="h-[28rem] w-full" />}>
        <Preferences />
      </Suspense>
    </>
  );
}

async function Preferences() {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const [prefs, settings] = await Promise.all([
    supabase.from("notification_preferences").select("category, in_app, email").eq("user_id", user.id),
    supabase.from("notification_settings").select("digest_frequency, emails_paused").eq("user_id", user.id).maybeSingle(),
  ]);

  return (
    <NotificationPreferences
      userId={user.id}
      initialPrefs={Object.fromEntries((prefs.data ?? []).map((p) => [p.category, { in_app: p.in_app, email: p.email }]))}
      initialDigest={settings.data?.digest_frequency ?? "daily"}
      initialPaused={settings.data?.emails_paused ?? false}
    />
  );
}
