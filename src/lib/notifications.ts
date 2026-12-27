import "server-only";
import { createClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/dates";
import { notificationText } from "@/lib/db-text";
import { dbTranslator } from "@/i18n/server";
import type { Locale } from "@/i18n/locales";

// The bell's notifications (Step 14). The database creates them (trigger on leave_requests);
// here we only read them and mark them as read. RLS returns only the user's own.
// Their texts are written in English by the database; notificationText() gives them in
// the user's language.

export type NotificationKind =
  | "request_approved"
  | "request_rejected"
  | "decision_changed"
  | "needs_decision"
  | "review_requested"
  | "request_cancelled"
  | "schedule_published" // from 0017 (weekly publishing, removed in 0018)
  | "schedule_changed"
  | "swap_requested" // shift swaps, from 0021
  | "swap_accepted"
  | "swap_declined"
  | "swap_approved"
  | "swap_rejected"
  | "swap_cancelled";

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  ago: string; // "5 min ago"
  createdAt: string; // for "Load more"
};

export const PAGE_SIZE = 20;

// Newest first. `before` = the createdAt of the last one shown, to load older ones ("Load more").
// Hidden (dismissed) notifications are never returned.
export async function listNotifications({
  before,
  limit = PAGE_SIZE,
  locale,
}: {
  before?: string;
  limit?: number;
  locale: Locale;
}): Promise<{
  items: NotificationItem[];
  hasMore: boolean;
}> {
  const supabase = await createClient();
  let query = supabase
    .from("notifications")
    .select("id, kind, title, body, link, read_at, created_at")
    .is("dismissed_at", null)
    .order("created_at", { ascending: false })
    .limit(limit + 1); // one extra tells us if there are more
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const now = Date.now();
  const t = await dbTranslator();
  const items = data.slice(0, limit).map((n) => ({
    id: n.id,
    kind: n.kind as NotificationKind,
    ...notificationText(n.title, n.body, t, locale, new Date(n.created_at)),
    link: n.link,
    read: n.read_at !== null,
    ago: timeAgo(n.created_at, now, "short", locale),
    createdAt: n.created_at,
  }));
  return { items, hasMore: data.length > limit };
}

export async function countUnread(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null)
    .is("dismissed_at", null);
  return count ?? 0;
}

// Mark one notification (or all visible ones, without an id) as read.
export async function markRead(id?: string) {
  const supabase = await createClient();
  let query = supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null)
    .is("dismissed_at", null);
  if (id) query = query.eq("id", id);
  const { error } = await query;
  if (error) throw new Error(error.message);
}

// Hide one notification (the × button), or bring it back (Undo).
export async function setDismissed(id: string, dismissed: boolean) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ dismissed_at: dismissed ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// "Clear all read": hide every notification that's already read.
export async function dismissAllRead() {
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ dismissed_at: new Date().toISOString() })
    .not("read_at", "is", null)
    .is("dismissed_at", null);
  if (error) throw new Error(error.message);
}
