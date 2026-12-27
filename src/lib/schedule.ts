// The schedule (Step 20): types and helpers shared by the server and the browser.
// Dates are plain "YYYY-MM-DD" strings and times "HH:MM", so they mean the same everywhere.
// The rules live in the database (migrations 0017 + 0018):
//   each person has a REGULAR WEEK that repeats; a planner can change ONE day,
//   or change the regular week from a date. Approved time off always wins.

import { intlLocale, type Locale } from "@/i18n/locales";
import type { Role } from "@/lib/team";

export type ShiftColor = "morning" | "evening" | "night" | "other";

export type ShiftTemplate = {
  id: string;
  name: string;
  start: string; // "08:00"
  end: string; // "24:00" = midnight at the end of the day
  color: ShiftColor;
  archived: boolean;
};

// Where a row of the schedule comes from. "holiday" is a public holiday: a day off for
// everyone, unless a planner changes that day (then it's "changed").
export type ShiftSource =
  "regular" | "changed" | "day_off" | "time_off" | "holiday";

// One shift on the schedule.
export type ScheduleShift = {
  start: string;
  end: string;
  hours: number;
  templateId: string | null;
  templateName: string | null;
  color: ShiftColor;
};

// What one person has on one day.
export type ScheduleDay = {
  shifts: ScheduleShift[];
  changed: boolean; // this day differs from the regular week
  dayOff: boolean; // changed to a day off
  timeOff: string | null; // approved time off: the leave type ("Annual leave")
  holiday: string | null; // public holiday without a shift: its name ("Christmas Day")
  note: string | null; // the planner's note on a changed day
};

// A row of the week grid.
export type SchedulePerson = {
  id: string;
  name: string;
  role: Role;
  contractHours: number | null; // only for the people who plan
  days: Record<string, ScheduleDay>;
};

export type ScheduleWarning = {
  employeeId: string;
  day: string | null; // null = about the whole week (hours)
  kind: "hours" | "rest" | "holiday" | "conflict";
  message: string;
};

// What the forms send to the database: one shift of a day or of a weekday.
export type ShiftInput = {
  start: string;
  end: string;
  templateId: string | null;
};

// "team" in the URL: a team id, or "none" for the people without a team.
export const NO_TEAM = "none";

// The colours' names are in the messages: schedule.colors.<color>.
export const SHIFT_COLORS: ShiftColor[] = [
  "morning",
  "evening",
  "night",
  "other",
];

// ISO weekdays, Monday first (the week starts on Monday in all our languages).
export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

// "Monday" / "e hënë" / "lunedì" (or "Mon" / "Hën" / "lun" with "short").
export function weekdayName(
  isoWeekday: number,
  locale: Locale,
  width: "long" | "short" = "long",
) {
  // 2026-01-05 is a Monday
  return formatDate(
    addDays("2026-01-05", isoWeekday - 1),
    { weekday: width },
    locale,
  );
}

// Same look as the landing page's roster: amber morning, violet evening, blue night.
export const COLOR_CLASSES: Record<ShiftColor, string> = {
  morning: "border-amber bg-amber/15",
  evening: "border-dusk bg-dusk/15",
  night: "border-night bg-night/15",
  other: "border-muted bg-muted/10",
};

// For the colour dot in lists.
export const COLOR_DOT: Record<ShiftColor, string> = {
  morning: "bg-amber",
  evening: "bg-dusk",
  night: "bg-night",
  other: "bg-muted",
};

export const toColor = (c: string | null | undefined): ShiftColor =>
  c === "morning" || c === "evening" || c === "night" ? c : "other";

export const emptyDay = (): ScheduleDay => ({
  shifts: [],
  changed: false,
  dayOff: false,
  timeOff: null,
  holiday: null,
  note: null,
});

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parse = (day: string) => new Date(day + "T00:00:00Z");

export function addDays(day: string, n: number) {
  const d = parse(day);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

// ISO weekday: Monday = 1 … Sunday = 7
export const weekdayOf = (day: string) => parse(day).getUTCDay() || 7;

// The Monday of the week `day` is in.
export const mondayOf = (day: string) => addDays(day, 1 - weekdayOf(day));

export const isDate = (s: string | undefined): s is string =>
  /^\d{4}-\d{2}-\d{2}$/.test(s ?? "") && !isNaN(parse(s!).getTime());

// The 7 days of the week starting on Monday `start`.
export const weekDays = (start: string) =>
  Array.from({ length: 7 }, (_, i) => addDays(start, i));

export function formatDate(
  day: string,
  opts: Intl.DateTimeFormatOptions,
  locale: Locale,
) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: "UTC",
    ...opts,
  }).format(parse(day));
}

// "21–27 Dec 2026", "28 Dec 2026 – 3 Jan 2027" (in the user's language)
export function weekLabel(start: string, locale: Locale) {
  const end = addDays(start, 6);
  const f = (day: string, o: Intl.DateTimeFormatOptions) =>
    formatDate(day, o, locale);
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  if (start.slice(0, 4) !== end.slice(0, 4))
    return `${f(start, full)} – ${f(end, full)}`;
  if (start.slice(0, 7) !== end.slice(0, 7))
    return `${f(start, { day: "numeric", month: "short" })} – ${f(end, full)}`;
  return `${f(start, { day: "numeric" })}–${f(end, full)}`;
}

// "08:00:00" from the database -> "08:00" (24:00 stays 24:00)
export const formatTime = (t: string) => t.slice(0, 5);

export const formatShift = (s: { start: string; end: string }) =>
  `${s.start}–${s.end}`;

const minutes = (t: string) =>
  Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// Hours of a shift; an end at or before the start means it ends the next day.
export function shiftHours(start: string, end: string) {
  const diff = minutes(end) - minutes(start);
  return (diff <= 0 ? diff + 24 * 60 : diff) / 60;
}

// The most hours per week a person can be planned for from the person form.
export const MAX_WEEKLY_HOURS = 80;

// Hours per week for one shift type on some days: 8h × 5 days = 40h.
// Rounded to the nearest half hour, like contract hours.
export function weeklyHours(
  shift: { start: string; end: string },
  days: number,
) {
  return Math.round(shiftHours(shift.start, shift.end) * days * 2) / 2;
}

// "8h", "7.5h" ("7,5h" in Albanian and Italian)
export const formatHours = (h: number, locale: Locale) =>
  `${new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 }).format(Math.round(h * 10) / 10)}h`;

// A time input can't show 24:00, so midnight is "00:00" there. Both mean the same
// to the database: an end at or before the start is the next day.
export const toInputTime = (t: string) => (t === "24:00" ? "00:00" : t);

// "Today", "Tomorrow", "Wed 23 Dec" ("Sot", "Nesër", "mër 23 dhj"; "Oggi", "Domani", …)
export function relativeDay(day: string, today: string, locale: Locale) {
  if (day === today || day === addDays(today, 1)) {
    const word = new Intl.RelativeTimeFormat(intlLocale(locale), {
      numeric: "auto",
    }).format(day === today ? 0 : 1, "day");
    return word.charAt(0).toLocaleUpperCase(intlLocale(locale)) + word.slice(1);
  }
  return formatDate(
    day,
    { weekday: "short", day: "numeric", month: "short" },
    locale,
  );
}

// The person form's simple view of a regular week: ONE shift type and the days with a shift.
// When the week has different shift types (or custom times, or two shifts on a day), the most
// common shift type is shown and `mixed` is true.
export type RegularSummary = {
  templateId: string; // "" = no shift
  days: number[]; // 1 = Monday … 7 = Sunday
  mixed: boolean;
};

export function summarizeRegular(
  week: Record<number, ShiftInput[]>,
): RegularSummary {
  const all = Object.values(week).flat();
  const counts = new Map<string, number>();
  for (const s of all)
    if (s.templateId)
      counts.set(s.templateId, (counts.get(s.templateId) ?? 0) + 1);
  const templateId =
    [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  const days = Object.keys(week)
    .map(Number)
    .filter((d) => week[d].length > 0)
    .sort();
  const mixed =
    all.some((s) => s.templateId !== templateId) ||
    days.some((d) => week[d].length > 1);
  return { templateId, days, mixed };
}
