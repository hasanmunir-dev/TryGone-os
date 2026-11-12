import type { ReactNode } from "react";
import Link from "next/link";
import { Logo, LeafMark } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-forest-deep text-ivory lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Link href="/" className="relative z-10 w-fit">
          <Logo className="text-ivory [&>span:last-child]:text-sage" />
        </Link>
        <div className="relative z-10 max-w-md">
          <p className="font-hand text-2xl text-sage">Welcome back to the studio</p>
          <p className="mt-3 font-serif text-4xl leading-tight text-balance">
            One place for your team, your programs and the people you&apos;re growing.
          </p>
        </div>
        <p className="relative z-10 text-sm text-ivory/60">TryGone OS · for TryGone teams and partners</p>
        <LeafMark className="pointer-events-none absolute -right-24 -bottom-24 size-112 text-forest opacity-60" />
      </aside>

      <main className="flex flex-col px-4 py-8 sm:px-8">
        <div className="lg:hidden">
          <Link href="/" className="inline-block">
            <Logo />
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
