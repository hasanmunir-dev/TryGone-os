import { getCurrentUser } from "@/lib/auth/dal";
import { showPlatformAdminLink } from "@/lib/platform/admin";
import { UserMenuClient } from "./user-menu-client";

/** Server wrapper: reads the session (render inside <Suspense>). */
export async function UserMenu({ compact = false }: { compact?: boolean }) {
  const user = await getCurrentUser();
  return (
    <UserMenuClient
      compact={compact}
      isPlatformAdmin={await showPlatformAdminLink(user.id)}
      user={{ name: user.displayName ?? user.fullName, email: user.email, avatarPath: user.avatarPath }}
    />
  );
}
