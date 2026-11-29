import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { UserMenu } from "@/components/shell/user-menu";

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
        <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
          <UserMenu compact />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 py-10">
        <nav className="mb-8 flex gap-1 border-b text-sm">
          <Link href="/account" className="-mb-px border-b-2 border-transparent px-3 py-2 hover:border-line-strong">
            Profile
          </Link>
          <Link href="/account/notifications" className="-mb-px border-b-2 border-transparent px-3 py-2 hover:border-line-strong">
            Notifications
          </Link>
        </nav>
        {children}
      </main>
    </div>
  );
}
