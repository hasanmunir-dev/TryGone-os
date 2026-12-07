"use client";

import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { mergeSearch, useUrlFilters } from "./use-url-filters";

/** Page numbers around the current one, with gaps marked as 0. */
function numbers(page: number, pages: number) {
  const wanted = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return wanted.flatMap((n, i) => (i && n - wanted[i - 1] > 1 ? [0, n] : [n]));
}

/**
 * Links to the other pages of a list, keeping its filters. Shows nothing when
 * everything fits on one page.
 */
export function Pagination({
  page,
  pageSize,
  total,
  param = "page",
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  /** URL parameter holding the page number; one per list on a screen. */
  param?: string;
  className?: string;
}) {
  const { go, pending, pathname, searchParams } = useUrlFilters();
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;

  const link = (to: number, children: React.ReactNode, props: { label?: string; current?: boolean; off?: boolean } = {}) => {
    const changes = { [param]: to > 1 ? String(to) : undefined };
    const className = buttonVariants({ variant: props.current ? "outline" : "ghost", size: "sm" });
    return props.off ? (
      <span aria-hidden className={cn(className, "pointer-events-none opacity-40")}>
        {children}
      </span>
    ) : (
      <Link
        href={`${pathname}${mergeSearch(searchParams.toString(), changes)}`}
        scroll={false}
        prefetch={false}
        aria-label={props.label}
        aria-current={props.current ? "page" : undefined}
        className={className}
        onNavigate={(e) => {
          e.preventDefault();
          go(changes, { history: "push" });
        }}
      >
        {children}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Pages"
      data-pending={pending || undefined}
      className={cn("mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground", className)}
    >
      <span className="tabular-nums">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </span>
      <span className="flex flex-wrap items-center gap-1">
        {link(page - 1, <ChevronLeftIcon />, { label: "Previous page", off: page <= 1 })}
        {numbers(page, pages).map((n, i) =>
          n ? (
            <span key={n}>{link(n, n, { current: n === page, label: `Page ${n}` })}</span>
          ) : (
            <span key={`gap-${i}`} className="px-1">
              …
            </span>
          ),
        )}
        {link(page + 1, <ChevronRightIcon />, { label: "Next page", off: page >= pages })}
      </span>
    </nav>
  );
}
