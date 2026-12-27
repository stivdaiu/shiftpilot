// Small date helpers that respect the company's time zone.

import { intlLocale, type Locale } from "@/i18n/locales";

// Today's date (year, month, day) as it is in the given time zone.
export function todayIn(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day")));
}

// The 7 days (Monday to Sunday) of the week that contains `day`.
export function weekOf(day: Date) {
  const mondayOffset = (day.getUTCDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(day);
    d.setUTCDate(day.getUTCDate() - mondayOffset + i);
    return d;
  });
}

export function hourIn(timeZone: string) {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
}

// The time now in the company's time zone, as "HH:MM".
export function timeIn(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

export function formatDay(
  d: Date,
  options: Intl.DateTimeFormatOptions,
  locale: Locale,
) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: "UTC",
    ...options,
  }).format(d);
}

// "now", "5 min ago", "3 hr ago", "yesterday", "3 days ago", "2 wk ago"
// or, with "long": "5 minutes ago", "3 hours ago", "2 weeks ago". In the user's language.
export function timeAgo(
  iso: string,
  now: number,
  style: "short" | "long",
  locale: Locale,
) {
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), {
    numeric: "auto",
    style,
  });
  const minutes = (new Date(iso).getTime() - now) / 60_000;
  if (minutes > -1) return rtf.format(0, "second"); // "now"
  if (minutes > -60) return rtf.format(Math.round(minutes), "minute");
  const hours = minutes / 60;
  if (hours > -24) return rtf.format(Math.round(hours), "hour");
  const days = hours / 24;
  if (days > -7) return rtf.format(Math.round(days), "day");
  return rtf.format(Math.round(days / 7), "week");
}
