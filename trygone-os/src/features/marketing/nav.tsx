"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/features", label: "Features" },
  { href: "/for-clients", label: "For your clients" },
  { href: "/verify", label: "Verify certificate" },
];

function Links({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Main" className="ml-4 hidden gap-6 text-sm md:flex">
      {LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={pathname === link.href ? "page" : undefined}
          className={cn("link-underline py-1", pathname === link.href ? "font-medium" : "text-muted-foreground")}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

function CurrentLinks() {
  return <Links pathname={usePathname()} />;
}

export function MarketingNav() {
  return (
    <Suspense fallback={<Links pathname={null} />}>
      <CurrentLinks />
    </Suspense>
  );
}
