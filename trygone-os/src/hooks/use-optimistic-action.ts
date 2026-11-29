"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";

/**
 * For controls that save on change: show the new value at once, run the
 * Server Action, and fall back to the saved value if it fails.
 */
export function useOptimisticAction<T>(saved: T) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useOptimistic(saved);

  function change(next: T, action: () => Promise<ActionResult<unknown>>) {
    startTransition(async () => {
      setValue(next);
      try {
        const result = await action();
        if (!result.ok) toast.error(result.error);
        else if (result.message) toast.success(result.message);
      } catch {
        toast.error("Couldn't reach the server. Check your connection and try again.");
      }
      // Still a transition: the new value stays until fresh data has arrived.
      startTransition(() => router.refresh());
    });
  }

  return { value, pending, change };
}
