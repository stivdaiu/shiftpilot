import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  getBalance,
  getTeamCalendar,
  listHolidaysBetween,
  listLeaveTypes,
  listMyRequests,
} from "@/lib/leave-server";

// The tools the Leave assistant can use. Every tool runs as the logged-in user,
// so the database rules (RLS + functions from Step 7) still decide what is allowed.
// No tool here creates anything: the last one only PREPARES a request,
// and the employee must press "Send request" on the card.

const date = z.iso.date().describe("Date as YYYY-MM-DD");

export type LeaveProposal = {
  leaveTypeId: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  days: number;
  remainingAfter: number | null; // null = this type doesn't use holiday days
  note: string | null;
};

export type PrepareResult =
  | { ok: true; proposal: LeaveProposal }
  | { ok: false; problem: string };

export function leaveTools(me: { id: string }) {
  return {
    get_holiday_balance: tool({
      description:
        "Get the user's holiday days for a year: total, used (approved), waiting for approval, and remaining. Use this for any question about how many days they have.",
      inputSchema: z.object({
        year: z
          .number()
          .int()
          .min(2020)
          .max(2100)
          .optional()
          .describe("Defaults to this year"),
      }),
      execute: async ({ year }) => getBalance(null, year ?? null),
    }),

    count_working_days: tool({
      description:
        "Count how many working days a date range uses (skips weekends/non-working days and public holidays). Also lists the public holidays inside the range.",
      inputSchema: z.object({ start_date: date, end_date: date }),
      execute: async ({ start_date, end_date }) => {
        if (end_date < start_date)
          return { error: "end_date is before start_date" };
        const supabase = await createClient();
        const { data, error } = await supabase.rpc("count_leave_days", {
          from_day: start_date,
          to_day: end_date,
        });
        if (error) return { error: error.message };
        return {
          working_days: data as number,
          public_holidays: await listHolidaysBetween(start_date, end_date),
        };
      },
    }),

    list_public_holidays: tool({
      description:
        "List the company's public holidays between two dates (for example the next ones).",
      inputSchema: z.object({ start_date: date, end_date: date }),
      execute: async ({ start_date, end_date }) => ({
        holidays: (await listHolidaysBetween(start_date, end_date)).slice(
          0,
          20,
        ),
      }),
    }),

    list_my_requests: tool({
      description:
        "List the user's own time-off requests with their status (waiting, approved, rejected, cancelled).",
      inputSchema: z.object({}),
      execute: async () => {
        const requests = await listMyRequests(me.id);
        return {
          requests: requests.slice(0, 15).map((r) => ({
            type: r.typeName,
            start_date: r.startDate,
            end_date: r.endDate,
            days: r.days,
            status: r.status === "pending" ? "waiting for approval" : r.status,
            manager_message: r.decisionNote,
          })),
        };
      },
    }),

    check_team_availability: tool({
      description:
        "See which teammates are already off (approved) between two dates, to warn the user before they ask for the same days.",
      inputSchema: z.object({ start_date: date, end_date: date }),
      execute: async ({ start_date, end_date }) => {
        if (end_date < start_date)
          return { error: "end_date is before start_date" };
        const people = await getTeamCalendar(start_date, end_date);
        const off = people
          .filter((p) => p.id !== me.id)
          .flatMap((p) =>
            p.leaves
              .filter((l) => l.status === "approved")
              .map((l) => ({
                name: p.name,
                team: p.team,
                start_date: l.startDate,
                end_date: l.endDate,
              })),
          );
        return { teammates_off: off, team_size: people.length };
      },
    }),

    prepare_leave_request: tool({
      description:
        "Prepare a time-off request for the user to review. It checks the dates and balance but does NOT send anything: the user sees a card and presses 'Send request' themselves. Only call this when the user clearly wants to ask for time off and the dates are known.",
      inputSchema: z.object({
        leave_type: z
          .string()
          .describe(
            "Name of the leave type, e.g. 'Annual leave' or 'Sick leave'",
          ),
        start_date: date,
        end_date: date,
        note: z
          .string()
          .max(300)
          .optional()
          .describe("Optional short note for the manager, in the user's words"),
      }),
      execute: async ({
        leave_type,
        start_date,
        end_date,
        note,
      }): Promise<PrepareResult> => {
        const types = await listLeaveTypes();
        const type = types.find(
          (t) => t.name.toLowerCase() === leave_type.toLowerCase(),
        );
        if (!type)
          return {
            ok: false,
            problem: `Unknown leave type. Choose one of: ${types.map((t) => t.name).join(", ")}`,
          };
        if (end_date < start_date)
          return {
            ok: false,
            problem: "The last day is before the first day.",
          };
        if (start_date.slice(0, 4) !== end_date.slice(0, 4))
          return {
            ok: false,
            problem: "Requests can't cross New Year. Split it into two.",
          };

        const supabase = await createClient();
        const { data: days, error } = await supabase.rpc("count_leave_days", {
          from_day: start_date,
          to_day: end_date,
        });
        if (error) return { ok: false, problem: error.message };
        if (days === 0)
          return {
            ok: false,
            problem: "These dates are all days off or public holidays.",
          };

        const mine = await listMyRequests(me.id);
        const clash = mine.find(
          (r) =>
            (r.status === "pending" || r.status === "approved") &&
            r.startDate <= end_date &&
            r.endDate >= start_date,
        );
        if (clash)
          return {
            ok: false,
            problem: `You already have time off from ${clash.startDate} to ${clash.endDate}.`,
          };

        let remainingAfter: number | null = null;
        if (type.usesBalance) {
          const balance = await getBalance(
            null,
            Number(start_date.slice(0, 4)),
          );
          remainingAfter = balance.remaining - (days as number);
          if (remainingAfter < 0) {
            return {
              ok: false,
              problem: `Not enough holiday days: this needs ${days}, you have ${balance.remaining} left.`,
            };
          }
        }

        return {
          ok: true,
          proposal: {
            leaveTypeId: type.id,
            leaveTypeName: type.name,
            startDate: start_date,
            endDate: end_date,
            days: days as number,
            remainingAfter,
            note: note?.trim() || null,
          },
        };
      },
    }),
  };
}

export type LeaveTools = ReturnType<typeof leaveTools>;
