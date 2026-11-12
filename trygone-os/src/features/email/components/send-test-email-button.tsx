"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { SendIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sendTestEmail } from "../actions";

export function SendTestEmailButton({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await sendTestEmail(orgSlug);
          if (result.ok) toast.success("Test email sent", { description: result.message });
          else toast.error("Test email not sent", { description: result.message });
          router.refresh();
        })
      }
    >
      <SendIcon data-icon="inline-start" />
      {pending ? "Sending…" : "Send test email to me"}
    </Button>
  );
}
