// Shift swaps (Step 21B): types and helpers shared by the server and the browser.
// The rules live in the database (migration 0021):
//   open -> a colleague accepts or declines -> an approver approves or rejects.
//   The schedule changes only when a swap is approved.

import type { BadgeTone } from "@/components/badge";
import { formatDate, formatShift } from "@/lib/schedule";

export type SwapStatus =
  "open" | "accepted" | "declined" | "approved" | "rejected" | "cancelled";

// A shift on a day, as the swap forms and rows show it.
export type DayShift = { day: string; start: string; end: string };

export type Swap = {
  id: string;
  status: SwapStatus;
  shift: DayShift; // the requester's shift
  theirs: DayShift | null; // the colleague's shift; null = a give-away
  requesterId: string;
  requesterName: string;
  targetId: string | null; // the colleague asked (null = anyone in the team)
  targetName: string | null;
  takerName: string | null; // who answered
  teamName: string;
  note: string | null;
  reason: string | null; // the approver's reason when rejecting
  can: "answer" | "decide" | "cancel" | null; // what the logged-in person can do
};

export const SWAP_STATUS: Record<
  SwapStatus,
  { label: string; tone: BadgeTone }
> = {
  open: { label: "Waiting for a colleague", tone: "amber" },
  accepted: { label: "Waiting for approval", tone: "amber" },
  approved: { label: "Approved", tone: "leaf" },
  declined: { label: "Declined", tone: "neutral" },
  rejected: { label: "Rejected", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

// "Fri 25 Dec, 08:00–16:00"
export const shiftLabel = (s: DayShift) =>
  `${formatDate(s.day, { weekday: "short", day: "numeric", month: "short" })}, ${formatShift(s)}`;

// "Elira gives away Tue 12 Jan, 08:00–16:00"
// "Elira ↔ Marco: Wed 13 Jan, 08:00–16:00 for Thu 14 Jan, 16:00–24:00"
export const swapTitle = (s: Swap) =>
  s.theirs
    ? `${s.requesterName} ↔ ${s.targetName}: ${shiftLabel(s.shift)} for ${shiftLabel(s.theirs)}`
    : `${s.requesterName} gives away ${shiftLabel(s.shift)}`;

// A shift that is part of an active swap. `asked`: its owner made the request
// (the database allows one active request per shift); otherwise a colleague wants it.
export type SwapMark = {
  employeeId: string;
  day: string;
  start: string;
  asked: boolean;
};

export const swapMarks = (swaps: Swap[]): SwapMark[] =>
  swaps
    .filter((s) => s.status === "open" || s.status === "accepted")
    .flatMap((s) => {
      const mark = (
        employeeId: string,
        { day, start }: DayShift,
        asked: boolean,
      ) => ({ employeeId, day, start, asked });
      return [
        mark(s.requesterId, s.shift, true),
        ...(s.theirs && s.targetId ? [mark(s.targetId, s.theirs, false)] : []),
      ];
    });

// Is this shift part of an active swap, and did its owner ask for it?
export function swapOn(
  marks: SwapMark[],
  employeeId: string,
  day: string,
  start: string,
) {
  const hits = marks.filter(
    (m) => m.employeeId === employeeId && m.day === day && m.start === start,
  );
  return { active: hits.length > 0, asked: hits.some((m) => m.asked) };
}
