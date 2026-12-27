"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowLeftRight,
  Bell,
  CalendarDays,
  CalendarX,
  CircleCheck,
  CircleX,
  Inbox,
  MessageSquare,
  RefreshCw,
  X,
  type LucideIcon,
} from "lucide-react";
import type { NotificationItem, NotificationKind } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  clearReadNotifications,
  dismissNotification,
  getBellState,
  getNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "./actions";

const ICONS: Record<NotificationKind, [LucideIcon, string]> = {
  request_approved: [CircleCheck, "text-leaf"],
  request_rejected: [CircleX, "text-danger"],
  decision_changed: [RefreshCw, "text-amber"],
  needs_decision: [Inbox, "text-amber"],
  review_requested: [MessageSquare, "text-amber"],
  request_cancelled: [CalendarX, "text-muted"],
  schedule_published: [CalendarDays, "text-night"],
  schedule_changed: [CalendarDays, "text-night"],
  swap_requested: [ArrowLeftRight, "text-amber"],
  swap_accepted: [ArrowLeftRight, "text-amber"],
  swap_declined: [ArrowLeftRight, "text-muted"],
  swap_approved: [ArrowLeftRight, "text-leaf"],
  swap_rejected: [ArrowLeftRight, "text-danger"],
  swap_cancelled: [ArrowLeftRight, "text-muted"],
};

// New notifications arrive live (Supabase Realtime). If the live connection is down,
// the bell falls back to checking every minute, and always checks when the tab comes back.
const FALLBACK_MS = 60_000;
const UNDO_MS = 5_000; // how long "Undo" stays after dismissing one

type Dismissed = { item: NotificationItem; index: number };

// The bell with the unread count, and the list that opens under it.
// The list opens under the bell, to the left; on phones it spans the screen under the top bar.
export function NotificationBell() {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [dismissed, setDismissed] = useState<Dismissed | null>(null); // the last one hidden, for Undo
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [ringing, setRinging] = useState(false); // short pulse on the badge when something new arrives
  const [announcement, setAnnouncement] = useState(""); // read out by screen readers
  const [, startTransition] = useTransition();
  const live = useRef(false);
  const openRef = useRef(false);
  const shownRef = useRef(0); // how many are on screen, so a live refresh reloads as many
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const showList = useCallback((list: NotificationItem[], more: boolean) => {
    setItems(list);
    setHasMore(more);
    shownRef.current = list.length;
  }, []);

  const refreshCount = useCallback(() => {
    getUnreadCount().then(setUnread);
  }, []);

  // On load: the count, and who to listen for.
  useEffect(() => {
    getBellState().then((state) => {
      setUnread(state.unread);
      setEmployeeId(state.employeeId);
    });
  }, []);

  // Live: the database pushes changes to this user's notifications (RLS: only their own).
  useEffect(() => {
    if (!employeeId) return;
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    // Hand the user's login token to Realtime BEFORE joining. Without it, the join happens
    // as an anonymous visitor, and RLS (correctly) sends nothing.
    supabase.realtime.setAuth().then(() => {
      if (cancelled) return;
      channel = supabase
        .channel(`notifications:${employeeId}:${panelId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `employee_id=eq.${employeeId}`,
          },
          (change) => {
            refreshCount();
            if (openRef.current) {
              getNotifications({ limit: Math.max(20, shownRef.current) }).then(
                (page) => showList(page.items, page.hasMore),
              );
            }
            if (change.eventType === "INSERT") {
              // the newest, with its text in the user's language
              getNotifications({ limit: 1 }).then((page) =>
                setAnnouncement(
                  t("announce", { title: page.items[0]?.title ?? "" }),
                ),
              );
              setRinging(true);
              setTimeout(() => setRinging(false), 2500);
            }
          },
        )
        .subscribe((status) => {
          live.current = status === "SUBSCRIBED";
        });
    });

    return () => {
      cancelled = true;
      live.current = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [employeeId, panelId, refreshCount, showList, t]);

  // Fallback: check every minute while the live connection is down, and when the tab comes back.
  useEffect(() => {
    const timer = setInterval(
      () =>
        !live.current &&
        document.visibilityState === "visible" &&
        refreshCount(),
      FALLBACK_MS,
    );
    const onVisible = () =>
      document.visibilityState === "visible" && refreshCount();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshCount]);

  const close = useCallback(() => {
    setOpen(false);
    openRef.current = false;
    setDismissed(null);
  }, []);

  // Close on Escape (focus back to the bell) or a click outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open, close]);

  function toggle() {
    if (open) return close();
    setOpen(true);
    openRef.current = true;
    getNotifications().then((page) => {
      showList(page.items, page.hasMore);
      setUnread(page.unread);
    });
  }

  function openItem(item: NotificationItem) {
    close();
    if (!item.read) {
      showList(
        items?.map((n) => (n.id === item.id ? { ...n, read: true } : n)) ?? [],
        hasMore,
      );
      setUnread((n) => Math.max(0, n - 1));
      startTransition(() => markNotificationRead(item.id));
    }
    if (item.link) router.push(item.link);
  }

  function markAll() {
    showList(items?.map((n) => ({ ...n, read: true })) ?? [], hasMore);
    setUnread(0);
    startTransition(() => markAllNotificationsRead());
  }

  // × : hide it now, offer Undo for a few seconds.
  function dismiss(item: NotificationItem) {
    const list = items ?? [];
    const index = list.findIndex((n) => n.id === item.id);
    showList(
      list.filter((n) => n.id !== item.id),
      hasMore,
    );
    if (!item.read) setUnread((n) => Math.max(0, n - 1));
    setDismissed({ item, index });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setDismissed(null), UNDO_MS);
    startTransition(() => dismissNotification(item.id, true));
  }

  function undo() {
    if (!dismissed) return;
    const { item, index } = dismissed;
    const list = [...(items ?? [])];
    list.splice(Math.min(index, list.length), 0, item);
    showList(list, hasMore);
    if (!item.read) setUnread((n) => n + 1);
    setDismissed(null);
    startTransition(() => dismissNotification(item.id, false));
  }

  function clearRead() {
    showList(items?.filter((n) => !n.read) ?? [], hasMore);
    setDismissed(null);
    startTransition(async () => {
      await clearReadNotifications();
      // older read ones may also have been hidden: reload what's left
      const page = await getNotifications({
        limit: Math.max(20, shownRef.current),
      });
      showList(page.items, page.hasMore);
    });
  }

  function loadMore() {
    const last = items?.at(-1);
    if (!last) return;
    setLoadingMore(true);
    getNotifications({ before: last.createdAt }).then((page) => {
      showList(
        [
          ...(items ?? []),
          ...page.items.filter((n) => !items?.some((m) => m.id === n.id)),
        ],
        page.hasMore,
      );
      setLoadingMore(false);
    });
  }

  const label = unread > 0 ? t("labelUnread", { count: unread }) : t("title");
  const anyUnread = items?.some((n) => !n.read) ?? false;
  const anyRead = items?.some((n) => n.read) ?? false;

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        className="relative flex size-9 items-center justify-center rounded-md text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber"
      >
        <Bell className="size-[18px]" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber px-1 text-[10px] font-bold text-on-amber">
            {ringing && (
              <span
                className="absolute inset-0 rounded-full bg-amber motion-safe:animate-ping"
                aria-hidden="true"
              />
            )}
            <span className="relative">{unread > 9 ? "9+" : unread}</span>
          </span>
        )}
      </button>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={t("title")}
          className={cn(
            "z-50 flex max-h-[min(32rem,75dvh)] flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xl",
            // phones: across the screen under the top bar; desktop: under the bell, opening to the left
            "fixed inset-x-3 top-14 lg:absolute lg:inset-x-auto lg:right-0 lg:top-11 lg:w-[23rem]",
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="font-semibold text-ink">{t("title")}</p>
            <div className="flex items-center gap-1">
              {anyUnread && (
                <button
                  type="button"
                  onClick={markAll}
                  className={HEADER_BUTTON}
                >
                  {t("markAllRead")}
                </button>
              )}
              {anyRead && (
                <button
                  type="button"
                  onClick={clearRead}
                  className={HEADER_BUTTON}
                >
                  {t("clearRead")}
                </button>
              )}
            </div>
          </div>

          {items === null ? (
            <p className="px-4 py-8 text-center text-sm text-muted">
              {t("loading")}
            </p>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <Bell className="size-7 text-muted" aria-hidden="true" />
              <p className="font-semibold text-ink">{t("emptyTitle")}</p>
              <p className="text-sm text-muted">{t("emptyBody")}</p>
            </div>
          ) : (
            <div className="overflow-y-auto">
              <ul className="divide-y divide-line">
                {items.map((item) => {
                  const [Icon, color] = ICONS[item.kind];
                  return (
                    <li key={item.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => openItem(item)}
                        className={cn(
                          "flex w-full gap-3 py-3 pl-4 pr-11 text-left transition hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-none",
                          !item.read && "bg-amber/[0.06]",
                        )}
                      >
                        <Icon
                          className={cn("mt-0.5 size-[18px] shrink-0", color)}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              "block text-sm text-ink",
                              !item.read && "font-semibold",
                            )}
                          >
                            {item.title}
                          </span>
                          {item.body && (
                            <span className="mt-0.5 line-clamp-2 block text-sm text-muted">
                              {item.body}
                            </span>
                          )}
                          <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                            {!item.read && (
                              <span
                                className="size-1.5 rounded-full bg-amber"
                                aria-hidden="true"
                              />
                            )}
                            {!item.read && (
                              <span className="sr-only">{t("unread")}</span>
                            )}
                            {item.ago}
                          </span>
                        </span>
                      </button>
                      {/* × : always visible on phones; on desktop it appears on hover or keyboard focus */}
                      <button
                        type="button"
                        onClick={() => dismiss(item)}
                        aria-label={t("dismiss", { title: item.title })}
                        className="absolute right-2 top-2.5 flex size-7 items-center justify-center rounded-md text-muted transition hover:bg-line/60 hover:text-ink focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-amber lg:opacity-0 lg:group-hover:opacity-100"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {hasMore && (
                <div className="border-t border-line p-2 text-center">
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={loadingMore}
                    className={cn(HEADER_BUTTON, "px-4 py-1.5")}
                  >
                    {loadingMore ? t("loading") : t("loadMore")}
                  </button>
                </div>
              )}
            </div>
          )}

          {dismissed && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 border-t border-line bg-canvas px-4 py-2.5 text-sm"
            >
              <span className="text-ink">{t("dismissed")}</span>
              <button
                type="button"
                onClick={undo}
                className="rounded-md px-2 py-1 font-semibold text-ink underline underline-offset-2 hover:bg-line/60 focus-visible:outline-2 focus-visible:outline-amber"
              >
                {t("undo")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const HEADER_BUTTON =
  "rounded-md px-2 py-1 text-xs font-semibold text-muted hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber disabled:opacity-50";
