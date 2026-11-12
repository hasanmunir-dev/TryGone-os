import { cn } from "@/lib/utils";

/** Wordmark. Serif "TryGone" with a small sage leaf mark, matching the public site. */
export function Logo({ className, showOs = true }: { className?: string; showOs?: boolean }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 font-serif text-xl leading-none text-primary", className)}>
      <LeafMark className="size-[0.95em] translate-y-[0.1em] self-center" />
      <span>TryGone</span>
      {showOs ? (
        <span className="font-sans text-[0.6em] font-semibold tracking-[0.14em] text-muted-foreground uppercase">OS</span>
      ) : null}
    </span>
  );
}

export function LeafMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none">
      <path
        d="M4 20c0-8.5 5.5-15 16-16-.5 10.5-7 16-16 16Z"
        fill="currentColor"
        opacity="0.18"
      />
      <path
        d="M4 20c0-8.5 5.5-15 16-16-.5 10.5-7 16-16 16Zm0 0 9-9"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
