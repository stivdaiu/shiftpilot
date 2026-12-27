import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/dates";
import type { IcalEvent } from "@/lib/ical";
import { createTranslator } from "next-intl";
import { messagesFor } from "@/i18n/messages";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/locales";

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
  locale: Locale,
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
      ? timeAgo(data.last_used_at, Date.now(), "long", locale)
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
  const say = feedTexts(await feedLanguage(admin, token));
  return {
    personName: rows[0].person_name,
    events: rows.map((r) => ({
      uid: r.uid,
      title: say.title(r),
      details: r.details && say.details(r.details),
      free: r.kind !== "shift",
      ...(r.all_day || !r.starts_at || !r.ends_at
        ? { allDay: true, day: r.day }
        : { allDay: false, start: r.starts_at, end: r.ends_at }),
    })),
  };
}

// The language of the person the link belongs to (English if it can't be read).
async function feedLanguage(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  token: string,
): Promise<Locale> {
  const { data: feed } = await admin
    .from("calendar_feeds")
    .select("employee_id")
    .eq("token", token)
    .maybeSingle();
  if (!feed) return DEFAULT_LOCALE;
  const { data: person } = await admin
    .from("employees")
    .select("language")
    .eq("id", feed.employee_id)
    .maybeSingle();
  return isLocale(person?.language) ? person.language : DEFAULT_LOCALE;
}

// The database writes the feed's own words in English ("Shift", "(public holiday)",
// "changed for this day"); here they're put in the person's language. Shift type names,
// leave types and notes are the company's own words and stay as they are.
function feedTexts(locale: Locale) {
  const messages = messagesFor(locale);
  const t = createTranslator({ locale, messages, namespace: "calendarFeed" });
  const td = createTranslator({ locale, messages, namespace: "defaults" });
  const typeName = (name: string) =>
    name === "Owner’s day off" ? td("ownerDayOff") : name;
  return {
    title(r: EventRow) {
      if (!r.title) return t("timeOff");
      if (r.kind === "holiday") {
        const name = r.title.match(/^(.*) \(public holiday\)$/)?.[1];
        return name === undefined ? r.title : t("holiday", { name });
      }
      if (r.kind === "time_off") {
        // "Annual leave", or "Ana Hoxha: Annual leave" for a colleague
        const [, who, type] = r.title.match(/^(?:(.*): )?(.*)$/) ?? [];
        return who ? `${who}: ${typeName(type)}` : typeName(type);
      }
      // a shift without a type: "Shift 08:00–16:00"
      return r.title.replace(
        /(^|: )Shift (\d{2}:\d{2}–\d{2}:\d{2})$/,
        `$1${t("shift")} $2`,
      );
    },
    details: (details: string) =>
      details
        .split(" · ")
        .map((part) => (part === "changed for this day" ? t("changed") : part))
        .join(" · "),
  };
}
