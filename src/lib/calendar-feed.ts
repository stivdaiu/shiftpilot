import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/dates";
import type { IcalEvent } from "@/lib/ical";

// The private calendar link (migration 0022). The token in the link is the key to the
// person's shifts, so it must never be written to a log.

export type CalendarFeed = {
  token: string;
  includeTeam: boolean;
  lastUsed: string | null; // "2 hours ago"
};

// The logged-in person's own link, or null when they haven't made one.
export async function getMyCalendarFeed(
  employeeId: string,
): Promise<CalendarFeed | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("calendar_feeds")
    .select("token, include_team, last_used_at")
    .eq("employee_id", employeeId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    token: data.token,
    includeTeam: data.include_team,
    lastUsed: data.last_used_at
      ? timeAgo(data.last_used_at, Date.now(), "long")
      : null,
  };
}

type EventRow = {
  uid: string;
  kind: "shift" | "time_off" | "holiday";
  day: string;
  starts_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  title: string | null;
  details: string | null;
  person_name: string;
};

const PAGE = 1000; // Supabase returns at most 1000 rows per call by default

// Everything in the feed, or null when the link doesn't work (unknown token, or the
// person left). Nobody is logged in here, so this uses the server's secret key.
export async function readCalendarFeed(
  token: string,
): Promise<{ personName: string; events: IcalEvent[] } | null> {
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SECRET_KEY is not set");

  // A big company's feed has more rows than one call returns, so read it in pages.
  const rows: EventRow[] = [];
  let total = 0;
  do {
    const { data, error, count } = await admin
      .rpc("calendar_feed_events", { feed_token: token }, { count: "exact" })
      .order("day")
      .order("starts_at", { nullsFirst: true })
      .order("uid")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`calendar_feed_events failed (${error.code})`);
    const page = data as EventRow[];
    if (page.length === 0) break;
    rows.push(...page);
    total = count ?? 0;
  } while (rows.length < total);

  if (rows.length === 0) return null;
  return {
    personName: rows[0].person_name,
    events: rows.map((r) => ({
      uid: r.uid,
      title: r.title ?? "Time off",
      details: r.details,
      free: r.kind !== "shift",
      ...(r.all_day || !r.starts_at || !r.ends_at
        ? { allDay: true, day: r.day }
        : { allDay: false, start: r.starts_at, end: r.ends_at }),
    })),
  };
}
