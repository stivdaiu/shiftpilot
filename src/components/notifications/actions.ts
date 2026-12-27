"use server";

import { z } from "zod";
import { getLocale } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import {
  countUnread,
  dismissAllRead,
  listNotifications,
  markRead,
  setDismissed,
  type NotificationItem,
} from "@/lib/notifications";

// Called by the bell. Errors return empty results: a broken bell must never break a page.

export async function getUnreadCount(): Promise<number> {
  try {
    return await countUnread();
  } catch {
    return 0;
  }
}

// On load: the unread count, and who the user is (to listen for their new notifications live).
export async function getBellState(): Promise<{
  unread: number;
  employeeId: string | null;
}> {
  try {
    const [me, unread] = await Promise.all([
      getCurrentEmployee(),
      countUnread(),
    ]);
    return { unread, employeeId: me?.id ?? null };
  } catch {
    return { unread: 0, employeeId: null };
  }
}

type Page = { items: NotificationItem[]; unread: number; hasMore: boolean };

// The newest notifications. `before` loads older ones ("Load more"); `limit` lets a live
// refresh reload as many as are already on screen.
export async function getNotifications(
  options: { before?: string; limit?: number } = {},
): Promise<Page> {
  const before = z.iso.datetime({ offset: true }).safeParse(options.before);
  const limit = Math.min(Math.max(Math.round(options.limit ?? 20), 1), 100);
  try {
    const locale = await getLocale();
    const [page, unread] = await Promise.all([
      listNotifications({
        before: before.success ? before.data : undefined,
        limit,
        locale,
      }),
      countUnread(),
    ]);
    return { ...page, unread };
  } catch {
    return { items: [], unread: 0, hasMore: false };
  }
}

export async function markNotificationRead(id: string) {
  const parsed = z.uuid().safeParse(id);
  if (parsed.success) await markRead(parsed.data).catch(() => undefined);
}

export async function markAllNotificationsRead() {
  await markRead().catch(() => undefined);
}

// The × button (dismissed = true) and Undo (dismissed = false).
export async function dismissNotification(id: string, dismissed = true) {
  const parsed = z.uuid().safeParse(id);
  if (parsed.success)
    await setDismissed(parsed.data, dismissed).catch(() => undefined);
}

export async function clearReadNotifications() {
  await dismissAllRead().catch(() => undefined);
}
