"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { SEGMENT_LABELS } from "./nav";

export function Breadcrumbs({ orgSlug, orgName }: { orgSlug: string; orgName: string }) {
  const pathname = usePathname();
  const base = `/o/${orgSlug}`;
  const segments = pathname.startsWith(base) ? pathname.slice(base.length).split("/").filter(Boolean) : [];

  const crumbs = [
    { href: base, label: orgName },
    ...segments.map((segment, i) => ({
      href: `${base}/${segments.slice(0, i + 1).join("/")}`,
      label: SEGMENT_LABELS[segment] ?? (/^[0-9a-f-]{36}$/i.test(segment) ? "Details" : decodeURIComponent(segment)),
    })),
    // /projects/KEY/tasks has no page of its own (the board is the task view).
  ].filter((_, i) => !(segments[0] === "projects" && segments[2] === "tasks" && i === 3));

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <Fragment key={crumb.href}>
              {i > 0 ? <BreadcrumbSeparator className={i === 1 ? "hidden sm:block" : undefined} /> : null}
              <BreadcrumbItem className={i === 0 && crumbs.length > 1 ? "hidden sm:inline-flex" : undefined}>
                {last ? (
                  <BreadcrumbPage className="max-w-48 truncate">{crumb.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink render={<Link href={crumb.href} />} className="max-w-48 truncate">
                    {crumb.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
