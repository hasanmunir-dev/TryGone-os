"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Re-renders the server data when someone else changes the project: instantly
 * through the private Realtime topic project:{id}, with a slow poll as a
 * fallback.
 */
export function LiveRefresh({ projectId }: { projectId: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };

    const channel = supabase.channel(`project:${projectId}`, { config: { private: true } });
    (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel
        .on("broadcast", { event: "INSERT" }, refreshSoon)
        .on("broadcast", { event: "UPDATE" }, refreshSoon)
        .on("broadcast", { event: "DELETE" }, refreshSoon)
        .subscribe();
    })();
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [projectId, router]);

  return null;
}
