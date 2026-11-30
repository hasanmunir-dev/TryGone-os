import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { MarketingNav } from "@/features/marketing/nav";

// The public site of TryGone OS. Signed-in visitors to "/" are sent to their
// workspace by the proxy.

export const metadata: Metadata = {
  // The app itself stays out of search engines; these pages don't.
  robots: { index: true, follow: true },
};

const CONTACT = "info@trygone.com";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="container-page flex h-16 items-center gap-4">
          <Link href="/" aria-label="TryGone OS home">
            <Logo />
          </Link>
          <MarketingNav />
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
              Sign in
            </Link>
            <Link href="/request-access" className={buttonVariants({ className: "max-sm:hidden" })}>
              Request access
            </Link>
          </div>
        </div>
      </header>

      <main id="content" className="flex-1">
        {children}
      </main>

      <footer className="border-t bg-card">
        <div className="container-page flex flex-col gap-6 py-10 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm space-y-2">
            <Logo />
            <p className="text-sm text-muted-foreground">One workspace for your team, your projects and your clients.</p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <Link href="/features" className="link-underline">
              Features
            </Link>
            <Link href="/for-clients" className="link-underline">
              For your clients
            </Link>
            <Link href="/verify" className="link-underline">
              Verify a certificate
            </Link>
            <Link href="/request-access" className="link-underline">
              Request access
            </Link>
            <Link href="/login" className="link-underline">
              Sign in
            </Link>
            <a href={`mailto:${CONTACT}`} className="link-underline">
              {CONTACT}
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
