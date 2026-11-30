"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/account", label: "Profile" },
  { href: "/account/work", label: "Work" },
  { href: "/account/notifications", label: "Notifications" },
  { href: "/account/appearance", label: "Appearance" },
  { href: "/account/security", label: "Security" },
];

export function AccountTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Profile" className="mb-8 flex gap-1 overflow-x-auto border-b text-sm">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 whitespace-nowrap",
              active ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:border-line-strong",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
