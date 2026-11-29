"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function ProjectTabs({ base, canManage, isClient }: { base: string; canManage: boolean; isClient: boolean }) {
  const pathname = usePathname();
  const tabs = [
    { href: base, label: "Board", active: pathname === base || pathname.startsWith(`${base}/tasks/`) },
    { href: `${base}/list`, label: "List" },
    { href: `${base}/discussion`, label: "Discussion" },
    ...(isClient
      ? []
      : [
          { href: `${base}/sprints`, label: "Sprints" },
          { href: `${base}/access`, label: "People" },
        ]),
    ...(canManage ? [{ href: `${base}/settings`, label: "Settings" }] : []),
  ];

  return (
    <nav aria-label="Project" className="mb-5 flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const active = tab.active ?? pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-2 text-sm whitespace-nowrap",
              active ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
