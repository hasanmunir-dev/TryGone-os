import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { RefreshButton } from "@/components/shell/refresh-button";
import { UserMenu } from "@/components/shell/user-menu";
import { NotificationsBell } from "@/components/shell/notifications-bell";
import { AccountTabs } from "@/features/account/components/account-tabs";
import { ProfileSummary } from "@/features/account/components/profile-summary";
import { getCurrentUser } from "@/lib/auth/dal";

async function AccountBell() {
  const user = await getCurrentUser();
  return <NotificationsBell userId={user.id} />;
}

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh">
      <header className="flex h-14 items-center justify-between border-b px-4 sm:px-6">
        <div className="flex items-center gap-4">
          <Link href="/app" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-4" /> <span className="max-sm:sr-only">Back to workspace</span>
          </Link>
          <Logo className="max-sm:hidden" />
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton />
          <Suspense fallback={<Skeleton className="size-8 rounded-md" />}>
            <AccountBell />
          </Suspense>
          <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
            <UserMenu compact />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <Suspense fallback={<Skeleton className="mb-6 h-44 w-full" />}>
          <ProfileSummary />
        </Suspense>
        <Suspense fallback={<Skeleton className="mb-8 h-9 w-full" />}>
          <AccountTabs />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
