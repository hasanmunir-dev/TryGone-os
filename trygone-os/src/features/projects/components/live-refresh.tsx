"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTopics } from "@/lib/realtime/topics";

/**
 * Re-renders the server data when someone else changes the project: through the
 * private Realtime topic, with a slow poll as a fallback. Clients listen to the
 * progress topic, which carries no names.
 */
export function LiveRefresh({ projectId, isClient }: { projectId: string; isClient: boolean }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const shown = useRef(false);

  useTopics([`${isClient ? "progress" : "project"}:${projectId}`], () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 400);
  });

  useEffect(() => {
    // Coming back to a cached project page: show it at once, then catch up on
    // whatever changed while it was out of sight.
    if (shown.current) router.refresh();
    shown.current = true;
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, isClient ? 30_000 : 60_000); // clients rely on this until progress events reach them
    return () => {
      clearTimeout(timer.current);
      clearInterval(poll);
    };
  }, [projectId, isClient, router]);

  return null;
}
