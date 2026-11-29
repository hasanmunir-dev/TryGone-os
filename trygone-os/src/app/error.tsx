"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { LeafMark } from "@/components/brand/logo";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 px-4 text-center">
      <LeafMark className="size-10 text-primary" />
      <h1 className="font-serif text-3xl">Something went wrong</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Your work is safe. Try again, and if it keeps happening, tell your administrator what you were doing.
      </p>
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Go home
        </Link>
      </div>
    </div>
  );
}
