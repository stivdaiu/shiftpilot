import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  addDays,
  emptyDay,
  formatTime,
  toColor,
  type ScheduleDay,
  type SchedulePerson,
  type ScheduleShift,
  type ScheduleWarning,
  type ShiftColor,
  type ShiftInput,
  type ShiftSource,
  type ShiftTemplate,
} from "@/lib/schedule";
import type { Role } from "@/lib/team";
import { getLocale, getTranslations } from "next-intl/server";
import { warningText } from "@/lib/db-text";
import { dbTranslator } from "@/i18n/server";

// Wrappers for the schedule functions in the database (migrations 0017 + 0018).
// Shifts are never read or written directly: the functions combine the regular week,
// changed days and time off, and check who may see or plan whom.

// Shift types, in the order of the day. Archived ones only when asked.
export async function listTemplates({
  archived = false,
}: { archived?: boolean } = {}): Promise<ShiftTemplate[]> {
  const supabase = await createClient();
  let query = supabase
    .from("shift_templates")
    .select("id, name, start_time, end_time, color, archived")
    .order("start_time")
    .order("name");
  if (!archived) query = query.eq("archived", false);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (
    data as {
      id: string;
      name: string;
      start_time: string;
      end_time: string;
      color: ShiftColor;
      archived: boolean;
    }[]
  ).map((t) => ({
    id: t.id,
    name: t.name,
    start: formatTime(t.start_time),
    end: formatTime(t.end_time),
    color: toColor(t.color),
    archived: t.archived,
  }));
}

type ShiftFields = {
  start_time: string | null;
  end_time: string | null;
  hours: number | null;
  template_name: string | null;
  color: string | null;
  source: ShiftSource;
  note: string | null;
};

const toShift = (
  r: ShiftFields & { template_id?: string | null },
): ScheduleShift => ({
  start: formatTime(r.start_time!),
  end: formatTime(r.end_time!),
  hours: Number(r.hours),
  templateId: r.template_id ?? null,
  templateName: r.template_name,
  color: toColor(r.color),
});

// The words a day uses when the database gives none, in the user's language. The note of
// time off is its leave type: the owner's built-in type has a fixed English name.
type DayWords = { timeOff: (note: string | null) => string; holiday: string };
async function dayWords(): Promise<DayWords> {
  const t = await getTranslations("defaults");
  return {
    timeOff: (note) =>
      !note
        ? t("timeOff")
        : note === "Owner’s day off"
          ? t("ownerDayOff")
          : note,
    holiday: t("publicHoliday"),
  };
}

// Adds one row of week_schedule / my_shifts to a day.
function addToDay(
  day: ScheduleDay,
  r: ShiftFields & { template_id?: string | null },
  words: DayWords,
) {
  if (r.source === "time_off") day.timeOff = words.timeOff(r.note);
  if (r.source === "holiday") day.holiday = r.note ?? words.holiday;
  if (r.source === "day_off") {
    day.changed = true;
    day.dayOff = true;
    day.note = r.note;
  }
  if (r.source === "regular" || r.source === "changed") {
    day.shifts.push(toShift(r));
    if (r.source === "changed") {
      day.changed = true;
      day.note = r.note;
    }
  }
}

// A team's week (team null = the people without a team), one entry per person,
// manager first. Owner/HR may see every team, others only their own.
export async function getWeekSchedule(
  team: string | null,
  weekStart: string,
): Promise<SchedulePerson[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("week_schedule", {
    team,
    week_start: weekStart,
  });
  if (error) throw new Error(error.message);
  const words = await dayWords();

  const people = new Map<string, SchedulePerson>();
  for (const r of data as (ShiftFields & {
    employee_id: string;
    full_name: string;
    role: Role;
    contract_hours: number | null;
    day: string | null;
    template_id: string | null;
  })[]) {
    const person = people.get(r.employee_id) ?? {
      id: r.employee_id,
      name: r.full_name,
      role: r.role,
      contractHours:
        r.contract_hours === null ? null : Number(r.contract_hours),
      days: {},
    };
    people.set(r.employee_id, person);
    if (!r.day) continue; // the row that only says "this person is in the team"
    addToDay((person.days[r.day] ??= emptyDay()), r, words);
  }
  return [...people.values()].sort(
    (a, b) =>
      Number(b.role === "manager") - Number(a.role === "manager") ||
      a.name.localeCompare(b.name),
  );
}

// The logged-in person's own days (max 62 days), keyed by date.
export async function getMyShifts(
  from: string,
  to: string,
): Promise<Record<string, ScheduleDay>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_shifts", {
    from_day: from,
    to_day: to,
  });
  if (error) throw new Error(error.message);
  const words = await dayWords();
  const days: Record<string, ScheduleDay> = {};
  for (const r of data as (ShiftFields & { day: string })[]) {
    addToDay((days[r.day] ??= emptyDay()), r, words);
  }
  return days;
}

export async function listWarnings(
  team: string | null,
  weekStart: string,
): Promise<ScheduleWarning[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("schedule_warnings", {
    team,
    week_start: weekStart,
  });
  if (error) throw new Error(error.message);
  const [t, locale] = await Promise.all([dbTranslator(), getLocale()]);
  return (
    data as {
      employee_id: string;
      day: string | null;
      kind: ScheduleWarning["kind"];
      message: string;
    }[]
  ).map((w) => ({
    employeeId: w.employee_id,
    day: w.day,
    kind: w.kind,
    message: warningText(w.message, t, locale), // written in English by the database
  }));
}

// A person's regular week on a day: the shifts of each weekday (1 = Monday … 7 = Sunday).
export async function getRegularWeek(
  employeeId: string,
  onDay: string,
): Promise<Record<number, ShiftInput[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("regular_week", {
    emp: employeeId,
    on_day: onDay,
  });
  if (error) throw new Error(error.message);
  const week: Record<number, ShiftInput[]> = {};
  for (const r of data as {
    weekday: number;
    start_time: string;
    end_time: string;
    template_id: string | null;
  }[]) {
    (week[r.weekday] ??= []).push({
      start: formatTime(r.start_time),
      end: formatTime(r.end_time),
      templateId: r.template_id,
    });
  }
  return week;
}

// The next shift that hasn't ended yet (the dashboard card). `now` is "HH:MM" in the
// company's time zone. Owner and HR aren't scheduled, so they never have one.
export async function getNextShift(
  today: string,
  now: string,
): Promise<(ScheduleShift & { day: string }) | null> {
  const days = await getMyShifts(today, addDays(today, 30));
  for (const day of Object.keys(days).sort()) {
    for (const s of days[day].shifts) {
      // later day, still to come today, or overnight (ends tomorrow)
      if (day > today || s.end <= s.start || s.end > now) return { ...s, day };
    }
  }
  return null;
}
