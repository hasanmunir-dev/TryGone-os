"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellIcon, BellOffIcon, BellRingIcon, CheckCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useChatAlerts } from "@/features/messages/use-chat-alerts";
import { changedRecord, changedTable, useTopics } from "@/lib/realtime/topics";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Database } from "@/types/database.types";
import {
  enableDesktopNotifications,
  muteDesktopNotifications,
  showDesktopNotification,
  useDesktopNotifications,
} from "./browser-notifications";

type Notification_ = Pick<
  Database["public"]["Tables"]["notifications"]["Row"],
  "id" | "title" | "body" | "link" | "read_at" | "created_at" | "category"
>;

const PAGE = 20;
const ASKED = "tg:desktop-notifications:asked";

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

type Props = { userId: string; organizationId?: string };

/**
 * The bell's data lives in the browser (TanStack Query + Realtime). TanStack
 * Query reads the clock when it creates query state, which Cache Components
 * rejects during prerender, so the live bell mounts on the client only.
 */
export function NotificationsBell(props: Props) {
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
 * Outside an organization it lists everything the person has.
 */
function LiveNotificationsBell({ userId, organizationId }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const router = useRouter();
  const desktop = useDesktopNotifications();
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const queryKey = useMemo(() => ["notifications", userId, organizationId ?? "all"], [userId, organizationId]);

  const { data, isLoading } = useQuery({
    queryKey: [...queryKey, limit],
    placeholderData: (previous) => previous,
    queryFn: async () => {
      let list = supabase
        .from("notifications")
        .select("id, title, body, link, read_at, created_at, category")
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(limit);
      let unread = supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null)
        .is("archived_at", null);
      if (organizationId) {
        const scope = `organization_id.eq.${organizationId},organization_id.is.null`;
        list = list.or(scope);
        unread = unread.or(scope);
      }
      const [rows, count] = await Promise.all([list, unread]);
      if (rows.error) throw rows.error;
      return { items: (rows.data ?? []) as Notification_[], unread: count.count ?? 0 };
    },
  });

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
      const key = [...queryKey, limit];
      const previous = queryClient.getQueryData<{ items: Notification_[]; unread: number }>(key);
      if (previous) {
        const now = new Date().toISOString();
        queryClient.setQueryData(key, {
          unread: 0,
          items: previous.items.map((n) => ({ ...n, read_at: n.read_at ?? now })),
        });
      }
      return { previous, key };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(ctx.key, ctx.previous);
      toast.error("Couldn't mark notifications as read");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  const openNotification = (n: { id: string; link?: string | null; read_at?: string | null }) => {
    if (!n.read_at) markRead.mutate(n.id);
    if (n.link) {
      setOpen(false);
      router.push(n.link);
    }
  };

  const chatAlerts = useChatAlerts(userId);

  useTopics([`user:${userId}`], (_topic, message) => {
    if (changedTable(message) && changedTable(message) !== "notifications") return;
    queryClient.invalidateQueries({ queryKey });
    if (message.event !== "INSERT") return;
    const record = changedRecord<Notification_ & { type: string }>(message);
    if (!record?.id || !record.title) return;
    // Messages raise their own alert, one for each; don't say it twice.
    if (record.type?.startsWith("message.") && chatAlerts()) return;
    toast(record.title, { description: record.body ?? undefined });
    const { id, title, body, link } = record;
    showDesktopNotification({ id, title, body, onClick: () => openNotification({ id, link }) });
  });

  // Offer desktop notifications once per browser.
  useEffect(() => {
    if (desktop !== "default" || localStorage.getItem(ASKED)) return;
    const timer = setTimeout(() => {
      localStorage.setItem(ASKED, "1");
      toast("Get notifications on your desktop?", {
        description: "You'll see them even when this tab is in the background.",
        duration: 15_000,
        action: { label: "Turn on", onClick: () => void enableDesktopNotifications() },
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [desktop]);

  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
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
      {/* As tall as its content, up to the room below the bell; then the list scrolls. */}
      <PopoverContent
        align="end"
        className="max-h-[min(var(--available-height),36rem)] w-[min(24rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0"
      >
        <div className="flex shrink-0 items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          <Button variant="ghost" size="xs" disabled={unread === 0 || markAllRead.isPending} onClick={() => markAllRead.mutate()}>
            <CheckCheckIcon data-icon="inline-start" /> Mark all read
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {isLoading ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : !items.length ? (
            <div className="p-8 text-center">
              <BellIcon className="mx-auto mb-2 size-6 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">You&apos;re all caught up.</p>
            </div>
          ) : (
            <>
              <ul className="divide-y">
                {items.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={cn(
                        "flex w-full gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted",
                        !n.read_at && "bg-secondary/40",
                      )}
                      onClick={() => openNotification(n)}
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
              {items.length >= limit ? (
                <div className="border-t p-2 text-center">
                  <Button variant="ghost" size="xs" onClick={() => setLimit((n) => n + PAGE)}>
                    Show older
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>
        {desktop !== "unsupported" ? (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
            {desktop === "denied" ? (
              <span>Desktop notifications are blocked in your browser&apos;s site settings.</span>
            ) : (
              <>
                <span>Desktop notifications are {desktop === "on" ? "on" : "off"}.</span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => (desktop === "on" ? muteDesktopNotifications() : void enableDesktopNotifications())}
                >
                  {desktop === "on" ? <BellOffIcon data-icon="inline-start" /> : <BellRingIcon data-icon="inline-start" />}
                  {desktop === "on" ? "Turn off" : "Turn on"}
                </Button>
              </>
            )}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
