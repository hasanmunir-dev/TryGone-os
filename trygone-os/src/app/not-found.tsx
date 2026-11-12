import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

// Also catches notFound() from the /o/[orgSlug] layout (unknown or foreign
// organization): a segment's own not-found.tsx can't catch its layout's errors.
export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="font-hand text-2xl text-accent-foreground">Hmm.</p>
      <h1 className="mt-1 font-serif text-3xl">We can&apos;t find that</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        The organization or page doesn&apos;t exist, or you aren&apos;t a member of it.
      </p>
      <Link href="/" className={buttonVariants({ className: "mt-6" })}>
        Go to my workspace
      </Link>
    </div>
  );
}
