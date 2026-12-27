import { intlLocale, type Locale } from "@/i18n/locales";
import type { LeaveStatus } from "@/lib/leave";
import type { Role } from "@/lib/team";

// A month as plain YYYY-MM-DD strings, so it works the same on server and client.
export type Month = {
  key: string;
  label: string;
  first: string;
  last: string;
  days: string[];
  prev: string;
  next: string;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

// `param` is "2027-01" from the URL; anything else falls back to the month of `today`.
export function monthFrom(
  param: string | undefined,
  today: string,
  locale: Locale,
): Month {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(param ?? "");
  const year = match ? Number(match[1]) : Number(today.slice(0, 4));
  const month = match ? Number(match[2]) - 1 : Number(today.slice(5, 7)) - 1;

  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0));
  const days = Array.from({ length: last.getUTCDate() }, (_, i) =>
    iso(new Date(Date.UTC(year, month, i + 1))),
  );
  const key = (d: Date) => iso(d).slice(0, 7);

  return {
    key: key(first),
    label: new Intl.DateTimeFormat(intlLocale(locale), {
      timeZone: "UTC",
      month: "long",
      year: "numeric",
    }).format(first),
    first: iso(first),
    last: iso(last),
    days,
    prev: key(new Date(Date.UTC(year, month - 1, 1))),
    next: key(new Date(Date.UTC(year, month + 1, 1))),
  };
}

// ISO weekday: Monday = 1 ... Sunday = 7
export const isoWeekday = (day: string) =>
  new Date(day + "T00:00:00Z").getUTCDay() || 7;

export type CalendarLeave = {
  id: string;
  startDate: string;
  endDate: string;
  status: LeaveStatus;
  type: string | null;
};
export type CalendarPerson = {
  id: string;
  name: string;
  team: string | null;
  role: Role;
  leaves: CalendarLeave[];
};
