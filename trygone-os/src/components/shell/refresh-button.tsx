"use client";

import { useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { refreshData } from "@/lib/data/refresh";
import { cn } from "@/lib/utils";

/** Fetch everything on this page again. */
export function RefreshButton({ orgSlug }: { orgSlug?: string }) {
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Refresh"
      title="Refresh this page"
      aria-busy={pending}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            // Data loaded in the browser (messages, notifications) and on the server.
            await Promise.all([queryClient.invalidateQueries(), refreshData(orgSlug)]);
          } catch {
            toast.error("Couldn't refresh. Check your connection and try again.");
          }
        })
      }
    >
      <RefreshCwIcon className={cn(pending && "animate-spin")} />
    </Button>
  );
}
