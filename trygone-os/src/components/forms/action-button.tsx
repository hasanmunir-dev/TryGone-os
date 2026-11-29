"use client";

import type { ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/hooks/use-server-action";
import type { ActionResult } from "@/lib/action-result";

/** Runs a Server Action on click. If it returns `data.href`, navigates there. */
export function ActionButton({
  action,
  children,
  ...props
}: ComponentProps<typeof Button> & { action: () => Promise<ActionResult<{ href?: string } | undefined>> }) {
  const router = useRouter();
  const { pending, run } = useServerAction();
  return (
    <Button
      type="button"
      {...props}
      disabled={pending || props.disabled}
      onClick={() =>
        run(action, (data) => {
          if (data?.href) router.push(data.href);
        })
      }
    >
      {children}
    </Button>
  );
}
