import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getMyShifts, getWeekSchedule } from "@/lib/schedule-server";
import { getEmployee, listTeams } from "@/lib/team-server";
import { listSwaps } from "@/lib/swaps-server";
import type { DayShift, SwapStatus } from "@/lib/swaps";
import {
  addDays,
  formatDate,
  formatHours,
  formatTime,
  mondayOf,
  shiftHours,
  type ScheduleDay,
  type ShiftSource,
} from "@/lib/schedule";
import type { CurrentEmployee } from "@/lib/auth";

// The tools for schedule questions. They only READ: no tool here changes a shift.
// Every tool runs as the logged-in user, so the functions from 0018 and 0019 decide
// who may see what: owner/HR every team, managers and employees their own team.

type Me = Pick<CurrentEmployee, "id" | "role">;
type Problem = { problem: string };

const MAX_DAYS = 31;
const MAX_CANDIDATES = 8;
const MIN_REST_MINUTES = 11 * 60;

const date = z.iso.date().describe("Date as YYYY-MM-DD");
const teamName = z
  .string()
  .max(100)
  .optional()
  .describe(
    "Team name. Only for owner and HR; everyone else always gets their own team.",
  );

const SOURCE_WORDS: Record<ShiftSource, string> = {
  regular: "shift",
  changed: "changed",
  day_off: "day off",
  time_off: "time off",
  holiday: "public holiday",
};

// "public holiday: Christmas Day"
const holidayWords = (name: string | null) =>
  name ? `${SOURCE_WORDS.holiday}: ${name}` : SOURCE_WORDS.holiday;

// A shift in a swap: "2026-12-25 (Fri) 08:00–16:00"
const swapShift = (s: DayShift) => `${withWeekday(s.day)} ${s.start}–${s.end}`;

const round = (h: number) => Math.round(h * 10) / 10;

// The assistant's tools speak English to the AI (its replies get their language in 23c).
const SWAP_STATUS_TEXT: Record<SwapStatus, string> = {
  open: "Waiting for a colleague",
  accepted: "Waiting for approval",
  approved: "Approved",
  declined: "Declined",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

// "2026-12-22 (Tue)", so the AI never has to work out the weekday
const withWeekday = (day: string) =>
  `${day} (${formatDate(day, { weekday: "short" }, "en")})`;

// Errors become a sentence the AI can pass on.
async function orProblem<T>(run: () => Promise<T>): Promise<T | Problem> {
  try {
    return await run();
  } catch (e) {
    return {
      problem: e instanceof Error ? e.message : "The schedule can't be read.",
    };
  }
}

type DayEntry = {
  day: string;
  source: string;
  start?: string;
  end?: string;
  hours?: number;
  shift_type?: string;
  reason?: string; // the type of time off
  note?: string; // the planner's note on a changed day
};

// One entry per shift, or one for a day off / time off / public holiday.
function dayEntries(
  day: string,
  d: ScheduleDay,
  showReason: boolean,
): DayEntry[] {
  const when = withWeekday(day);
  if (d.timeOff)
    return [
      {
        day: when,
        source: SOURCE_WORDS.time_off,
        reason: showReason ? d.timeOff : undefined,
      },
    ];
  if (d.holiday) return [{ day: when, source: holidayWords(d.holiday) }];
  if (d.dayOff)
    return [
      { day: when, source: SOURCE_WORDS.day_off, note: d.note ?? undefined },
    ];
  return d.shifts.map((s) => ({
    day: when,
    start: s.start,
    end: s.end,
    hours: round(s.hours),
    shift_type: s.templateName ?? undefined,
    source: d.changed ? SOURCE_WORDS.changed : SOURCE_WORDS.regular,
    note: d.note ?? undefined,
  }));
}

const hoursIn = (days: Record<string, ScheduleDay>) =>
  round(
    Object.values(days)
      .flatMap((d) => d.shifts)
      .reduce((sum, s) => sum + s.hours, 0),
  );

type DayRow = {
  employee_id: string;
  full_name: string;
  team_name: string | null;
  start_time: string | null;
  end_time: string | null;
  hours: number | null;
  template_name: string | null;
  source: ShiftSource;
  note: string | null;
};

async function readDay(day: string): Promise<DayRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("day_schedule", { on_day: day });
  if (error) throw new Error(error.message);
  return data as DayRow[];
}

// Owner/HR: the team with this name (case doesn't matter).
async function findTeam(
  name: string,
): Promise<{ id: string; name: string } | Problem> {
  const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const teams = await listTeams();
  return (
    teams.find((t) => key(t.name) === key(name)) ?? {
      problem: `There is no team “${name}”. Teams: ${teams.map((t) => t.name).join(", ") || "none yet"}.`,
    }
  );
}

// The team whose week is shown.
async function teamForWeek(
  me: Me,
  name: string | undefined,
): Promise<{ id: string; name: string } | Problem> {
  if (me.role !== "owner" && me.role !== "hr") {
    const self = await getEmployee(me.id);
    return self?.teamId
      ? { id: self.teamId, name: self.teamName ?? "Your team" }
      : { problem: "You're not in a team yet, so there is no team schedule." };
  }
  if (name) return findTeam(name);
  const teams = await listTeams();
  if (teams.length === 1) return teams[0];
  return {
    problem: teams.length
      ? `Which team? Teams: ${teams.map((t) => t.name).join(", ")}.`
      : "There are no teams yet.",
  };
}

type Candidate = {
  employee_id: string;
  full_name: string;
  team_name: string | null;
  week_hours: number;
  contract_hours: number;
  over_contract: boolean;
  short_rest: boolean;
  pending_time_off: boolean;
  works_that_day: boolean;
};

const minutes = (t: string) =>
  Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// cover_candidates only says THAT the rest is short. This finds how short: the smallest
// gap (in minutes) between the new shift and each person's shifts on the days around it.
async function restAround(day: string, start: string, end: string) {
  const newStart = minutes(start);
  const newEnd = newStart + shiftHours(start, end) * 60;
  const gaps = new Map<string, number>();
  const days = await Promise.all(
    [-1, 0, 1].map((n) => readDay(addDays(day, n))),
  );
  days.forEach((rows, i) => {
    for (const r of rows) {
      if (!r.start_time || !r.end_time) continue;
      const from = (i - 1) * 24 * 60 + minutes(r.start_time);
      const to = from + shiftHours(r.start_time, r.end_time) * 60;
      const gap = from >= newEnd ? from - newEnd : newStart - to;
      if (gap < 0) continue;
      gaps.set(
        r.employee_id,
        Math.min(gap, gaps.get(r.employee_id) ?? Infinity),
      );
    }
  });
  return gaps;
}

function restFlag(gap: number | undefined) {
  if (gap === undefined || gap > MIN_REST_MINUTES) return "less than 11h rest";
  if (gap === 0) return "no rest: right before or after another shift";
  return `only ${formatHours(gap / 60, "en")} rest`;
}

// `today` is the date in the company's time zone.
export function scheduleTools(me: Me, today: string) {
  const companyWide = me.role === "owner" || me.role === "hr";

  // Owner and HR aren't scheduled, so they have no shifts of their own.
  const mine = {
    get_my_shifts: tool({
      description:
        "Get the user's OWN shifts, days off, time off and public holidays between two dates, with the total hours. Without dates: today and the next 6 days. For 'this week' give Monday to Sunday. If the next shift isn't in the first 7 days, look further ahead (up to 31 days at a time). Days that aren't listed have no shift.",
      inputSchema: z.object({
        from: date.optional().describe("First day. Defaults to today"),
        to: date
          .optional()
          .describe("Last day. Defaults to 6 days after the first"),
      }),
      execute: async ({ from = today, to = addDays(from, 6) }) =>
        orProblem(async () => {
          if (to < from)
            return { problem: "The last day is before the first." };
          if (to > addDays(from, MAX_DAYS - 1))
            return { problem: "Ask for at most 31 days at a time." };
          const days = await getMyShifts(from, to);
          return {
            from: withWeekday(from),
            to: withWeekday(to),
            total_hours: hoursIn(days),
            days: Object.keys(days)
              .sort()
              .flatMap((d) => dayEntries(d, days[d], true)),
          };
        }),
    }),
  };

  const shared = {
    get_swaps: tool({
      description:
        "Get the shift swap requests that are still active and that the user may see: their own, the ones waiting for their answer or approval, and their team's. 'waiting_for_user' says what the user has to do. Requests that were approved, declined, rejected or cancelled are NOT listed: those are in the history on the Swaps page. It changes nothing.",
      inputSchema: z.object({}),
      execute: async () =>
        orProblem(async () => ({
          swaps: (await listSwaps()).map((s) => ({
            type: s.theirs ? "swap" : "give away",
            status: SWAP_STATUS_TEXT[s.status],
            from: s.requesterName,
            is_users_request: s.requesterId === me.id || undefined,
            shift: swapShift(s.shift),
            for_shift: s.theirs ? swapShift(s.theirs) : undefined,
            asked: s.targetName ?? "anyone in the team",
            accepted_by: s.takerName ?? undefined,
            waiting_for_user:
              s.can === "answer"
                ? "accept or decline"
                : s.can === "decide"
                  ? "approve or reject"
                  : undefined,
            note: s.note ?? undefined,
          })),
        })),
    }),

    get_day_schedule: tool({
      description:
        "See who works on one day, with their times, and who is off (day off, time off or public holiday). Owner and HR see every team, others their own team. For 'who works in the evening', keep the shifts that overlap the evening. People who aren't listed have no shift that day.",
      inputSchema: z.object({ day: date }),
      execute: async ({ day }) =>
        orProblem(async () => ({
          day: withWeekday(day),
          people: (await readDay(day)).map((r) => ({
            name: r.full_name,
            is_user: r.employee_id === me.id || undefined,
            team: r.team_name ?? undefined,
            start: r.start_time ? formatTime(r.start_time) : undefined,
            end: r.end_time ? formatTime(r.end_time) : undefined,
            hours: r.hours === null ? undefined : round(Number(r.hours)),
            shift_type: r.template_name ?? undefined,
            source:
              r.source === "holiday"
                ? holidayWords(r.note)
                : SOURCE_WORDS[r.source],
            // for time off, the note is the type of leave (the database hides it from colleagues)
            ...(r.source === "time_off"
              ? { reason: r.note ?? undefined }
              : r.source === "holiday"
                ? {} // its name is in the source
                : { note: r.note ?? undefined }),
          })),
        })),
    }),

    get_week_schedule: tool({
      description:
        "Get one team's schedule for a week (Monday to Sunday): each person's shifts, days off, time off, public holidays and total hours. For one day, use get_day_schedule instead.",
      inputSchema: z.object({
        week_start: date.describe("The Monday of the week, YYYY-MM-DD"),
        team_name: teamName,
      }),
      execute: async ({ week_start, team_name }) =>
        orProblem(async () => {
          const team = await teamForWeek(me, team_name);
          if ("problem" in team) return team;
          const monday = mondayOf(week_start);
          const people = await getWeekSchedule(team.id, monday);
          return {
            team: team.name,
            week_start: withWeekday(monday),
            people: people.map((p) => ({
              name: p.name,
              is_user: p.id === me.id || undefined,
              total_hours: hoursIn(p.days),
              contract_hours: p.contractHours ?? undefined,
              // the type of leave is private: colleagues only see "time off"
              days: Object.keys(p.days)
                .sort()
                .flatMap((d) =>
                  dayEntries(
                    d,
                    p.days[d],
                    me.role !== "employee" || p.id === me.id,
                  ),
                ),
            })),
          };
        }),
    }),
  };

  const planner = {
    find_cover: tool({
      description:
        "Find who could take a shift: people who aren't off and aren't already working at that time, best first, each with things to weigh. It changes nothing. To cover for a named person whose times aren't given, look up their shift with get_day_schedule first.",
      inputSchema: z.object({
        day: date,
        start_time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .describe("Start as HH:MM, e.g. 16:00"),
        end_time: z
          .string()
          .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/)
          .describe("End as HH:MM; midnight is 24:00"),
        team_name: teamName,
      }),
      execute: async ({ day, start_time, end_time, team_name }) =>
        orProblem(async () => {
          // Without a team: every team for owner/HR. The database keeps managers to their own.
          const team =
            companyWide && team_name ? await findTeam(team_name) : null;
          if (team && "problem" in team) return team;

          const supabase = await createClient();
          const { data, error } = await supabase.rpc("cover_candidates", {
            on_day: day,
            from_time: start_time,
            to_time: end_time,
            for_team: team?.id ?? null,
          });
          if (error) return { problem: error.message };
          const all = data as Candidate[];
          const best = all.slice(0, MAX_CANDIDATES);
          const rest = best.some((c) => c.short_rest)
            ? await restAround(day, start_time, end_time).catch(
                () => new Map<string, number>(),
              )
            : new Map<string, number>();

          return {
            day: withWeekday(day),
            start: start_time,
            end: end_time,
            people_found: all.length,
            people: best.map((c) => ({
              name: c.full_name,
              team: c.team_name ?? undefined,
              week_hours_with_this_shift: round(Number(c.week_hours)),
              contract_hours: Number(c.contract_hours),
              flags: [
                c.short_rest && restFlag(rest.get(c.employee_id)),
                c.over_contract &&
                  `would be over contract: ${formatHours(Number(c.week_hours), "en")} of ${formatHours(Number(c.contract_hours), "en")}`,
                c.pending_time_off && "has a time-off request waiting",
                c.works_that_day && "already has another shift that day",
              ].filter((f) => f !== false),
            })),
          };
        }),
    }),
  };

  return {
    ...(companyWide ? {} : mine),
    ...shared,
    ...(me.role === "employee" ? {} : planner),
  };
}
