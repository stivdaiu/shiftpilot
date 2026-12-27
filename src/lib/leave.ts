import { z } from "zod";
import type { BadgeTone } from "@/components/badge";
import { intlLocale, type Locale } from "@/i18n/locales";
import type { Role } from "@/lib/team";

export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

// The names are in the messages: timeOff.status.<status>.
export const LEAVE_STATUS_TONE: Record<LeaveStatus, BadgeTone> = {
  pending: "amber",
  approved: "leaf",
  rejected: "danger",
  cancelled: "neutral",
};

export type LeaveType = { id: string; name: string; usesBalance: boolean };

// The leave types screen (owner/HR): every type, hidden ones too, with how often it's used.
export type LeaveTypeDetails = LeaveType & {
  aiDecides: boolean;
  isActive: boolean;
  sortOrder: number;
  requestsThisYear: number; // waiting or approved requests this year
};

// Days left for one person, for the "Team" tab (owner/HR: everyone; manager: their team).
export type TeamBalance = {
  id: string;
  name: string;
  team: string | null;
  role: Role;
  entitlement: number;
  used: number;
  pending: number;
  remaining: number;
};

export type Balance = {
  year: number;
  entitlement: number;
  used: number;
  pending: number;
  remaining: number;
};

export type LeaveRequest = {
  id: string;
  typeName: string;
  usesBalance: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  days: number;
  note: string | null;
  status: LeaveStatus;
  decisionNote: string | null;
  decidedByAi: boolean;
  reviewRequested: boolean; // the employee asked a person to review an AI rejection
  createdAt: string;
};

export type Holiday = { day: string; name: string };

// The messages are keys of "errors" in messages/*.json, shown in the user's language.
export const leaveRequestSchema = z
  .object({
    leaveTypeId: z.uuid("leaveType"),
    startDate: z.iso.date("firstDay"),
    endDate: z.iso.date("lastDay"),
    note: z.string().trim().max(500, "note500").optional(),
  })
  .refine((r) => r.endDate >= r.startDate, {
    message: "lastBeforeFirst",
    path: ["endDate"],
  });

// "12 Aug" or "12–16 Aug 2027" style labels, in the user's language.
// Dates are plain YYYY-MM-DD strings.
export function formatRange(
  start: string,
  end: string,
  withYear: boolean,
  locale: Locale,
) {
  const s = new Date(start + "T00:00:00Z");
  const e = new Date(end + "T00:00:00Z");
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale(locale), {
      timeZone: "UTC",
      ...o,
    }).format(d);
  const year = withYear ? { year: "numeric" as const } : {};
  if (start === end)
    return fmt(s, {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...year,
    });
  if (
    s.getUTCMonth() === e.getUTCMonth() &&
    s.getUTCFullYear() === e.getUTCFullYear()
  ) {
    return `${fmt(s, { day: "numeric" })}–${fmt(e, { day: "numeric", month: "short", ...year })}`;
  }
  return `${fmt(s, { day: "numeric", month: "short" })} – ${fmt(e, { day: "numeric", month: "short", ...year })}`;
}
export type ApprovalItem = {
  id: string;
  employeeName: string;
  teamName: string | null;
  employeeRole: Role | null;
  teamSize: number; // active people in that team
  typeName: string;
  usesBalance: boolean;
  startDate: string;
  endDate: string;
  days: number;
  note: string | null;
  createdAt: string;
  daysLeftAfter: number | null; // holiday days left if approved (null = doesn't use balance)
  aiNote: string | null; // why ShiftPilot AI passed it to a person
  review: { aiReason: string | null; comment: string | null } | null; // the employee asked for a person to review the AI's rejection
  overlaps: {
    name: string;
    startDate: string;
    endDate: string;
    status: LeaveStatus;
  }[]; // teammates off at the same time
};

export type DecidedItem = {
  id: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  days: number;
  status: LeaveStatus;
  decisionNote: string | null;
  decidedByAi: boolean; // the decision stands as ShiftPilot AI made it (can still be changed)
  aiStatus: "approved" | "rejected" | "escalated" | null; // what the AI did, even if a person changed it later
};

// The most people from the team off on the same day, if this request is approved
// (this person + teammates already off or waiting).
export function peakOffTogether(
  item: Pick<ApprovalItem, "startDate" | "endDate" | "overlaps">,
) {
  let peak = 1;
  for (
    let d = new Date(item.startDate + "T00:00:00Z");
    d <= new Date(item.endDate + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const day = d.toISOString().slice(0, 10);
    peak = Math.max(
      peak,
      1 +
        item.overlaps.filter((o) => o.startDate <= day && o.endDate >= day)
          .length,
    );
  }
  return peak;
}
