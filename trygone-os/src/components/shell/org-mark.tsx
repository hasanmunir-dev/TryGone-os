import Image from "next/image";
import { orgLogoUrl } from "@/lib/org-logo";
import { cn } from "@/lib/utils";

/** The organization's logo, or its first letter. */
export function OrgMark({ name, logoPath, className }: { name: string; logoPath: string | null; className?: string }) {
  return logoPath ? (
    // The file is already small and served from storage with long caching.
    <Image
      src={orgLogoUrl(logoPath)}
      alt=""
      width={32}
      height={32}
      unoptimized
      className={cn("size-8 shrink-0 rounded-md bg-white object-contain", className)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-serif text-base text-sidebar-primary-foreground",
        className,
      )}
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}
