"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon, CheckCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Database } from "@/types/database.types";

type Notification = Pick<
  Database["public"]["Tables"]["notifications"]["Row"],
  "id" | "title" | "body" | "link" | "read_at" | "created_at" | "category"
>;

const timeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function relativeTime(iso: string) {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return timeFormat.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

const noopSubscribe = () => () => {};

/**
 * The bell's data lives in the browser (TanStack Query + Realtime). TanStack
 * Query reads the clock when it creates query state, which Cache Components
 * rejects during prerender, so the live bell mounts on the client only.
 */
export function NotificationsBell(props: { userId: string; organizationId: string }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) {
    return (
      <Button variant="ghost" size="icon" aria-label="Notifications" disabled>
        <BellIcon />
      </Button>
    );
  }
  return <LiveNotificationsBell {...props} />;
}

/**
 * Direct Supabase reads/writes under RLS ("notifications: own read/update"),
 * live via the private Realtime topic user:{id} (broadcast by a DB trigger).
 */
function LiveNotificationsBell({ userId, organizationId }: { userId: string; organizationId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const router = useRouter();
  const queryKey = useMemo(() => ["notifications", userId, organizationId], [userId, organizationId]);

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const scope = `organization_id.eq.${organizationId},organization_id.is.null`;
      const [list, unread] = await Promise.all([
        supabase
          .from("notifications")
          .select("id, title, body, link, read_at, created_at, category")
          .is("archived_at", null)
          .or(scope)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .is("read_at", null)
          .is("archived_at", null)
          .or(scope),
      ]);
      if (list.error) throw list.error;
      return { items: (list.data ?? []) as Notification[], unread: unread.count ?? 0 };
    },
  });

  useEffect(() => {
    let cancelled = false;
    const channel = supabase.channel(`user:${userId}`, { config: { private: true } });

    (async () => {
      await supabase.realtime.setAuth(); // private topics are authorized by RLS on realtime.messages
      if (cancelled) return;
      channel
        .on("broadcast", { event: "INSERT" }, (message) => {
          const record = (message.payload as { record?: { table?: string } & Partial<Notification> & { organization_id?: string | null } })?.record;
          const table = (message.payload as { table?: string })?.table;
          if (table && table !== "notifications") return;
          if (record?.organization_id && record.organization_id !== organizationId) return;
          queryClient.invalidateQueries({ queryKey });
          if (record?.title) toast(record.title, { description: record.body ?? undefined });
        })
        .on("broadcast", { event: "UPDATE" }, () => queryClient.invalidateQueries({ queryKey }))
        .subscribe();
    })();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [supabase, userId, organizationId, queryClient, queryKey]);

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("mark_all_notifications_read", { p_organization_id: organizationId });
      if (error) throw error;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<{ items: Notification[]; unread: number }>(queryKey);
      if (previous) {
        const now = new Date().toISOString();
        queryClient.setQueryData(queryKey, {
          unread: 0,
          items: previous.items.map((n) => ({ ...n, read_at: n.read_at ?? now })),
        });
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
      toast.error("Couldn't mark notifications as read");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const unread = data?.unread ?? 0;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} />
        }
      >
        <BellIcon />
        {unread > 0 ? (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-clay px-1 text-[0.625rem] leading-none font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          <Button variant="ghost" size="xs" disabled={unread === 0 || markAllRead.isPending} onClick={() => markAllRead.mutate()}>
            <CheckCheckIcon data-icon="inline-start" /> Mark all read
          </Button>
        </div>
        <ScrollArea className="max-h-96">
          {isLoading ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : !data?.items.length ? (
            <div className="p-8 text-center">
              <BellIcon className="mx-auto mb-2 size-6 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>
            </div>
          ) : (
            <ul className="divide-y">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={cn(
                      "flex w-full gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted",
                      !n.read_at && "bg-secondary/40",
                    )}
                    onClick={() => {
                      if (!n.read_at) markRead.mutate(n.id);
                      if (n.link) router.push(n.link);
                    }}
                  >
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-clay")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{n.title}</span>
                      {n.body ? <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span> : null}
                      <span className="mt-0.5 block text-[0.7rem] text-muted-foreground">{relativeTime(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
