import "server-only";
import { createClient } from "@/lib/supabase/server";
import { formatTime } from "@/lib/schedule";
import type { Swap } from "@/lib/swaps";

// The swaps the logged-in person may see (migration 0021), by date. Without `closed`:
// only the open and accepted ones from today on.
export async function listSwaps({
  closed = false,
}: { closed?: boolean } = {}): Promise<Swap[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_swaps", {
    include_closed: closed,
  });
  if (error) throw new Error(error.message);
  return (
    data as {
      id: string;
      status: Swap["status"];
      day: string;
      start_time: string;
      end_time: string;
      their_day: string | null;
      their_start: string | null;
      their_end: string | null;
      requester_id: string;
      requester_name: string;
      target_id: string | null;
      target_name: string | null;
      taker_name: string | null;
      team_name: string;
      note: string | null;
      reason: string | null;
      what_i_can_do: Swap["can"];
    }[]
  ).map((s) => ({
    id: s.id,
    status: s.status,
    shift: {
      day: s.day,
      start: formatTime(s.start_time),
      end: formatTime(s.end_time),
    },
    theirs:
      s.their_day && s.their_start && s.their_end
        ? {
            day: s.their_day,
            start: formatTime(s.their_start),
            end: formatTime(s.their_end),
          }
        : null,
    requesterId: s.requester_id,
    requesterName: s.requester_name,
    targetId: s.target_id,
    targetName: s.target_name,
    takerName: s.taker_name,
    teamName: s.team_name,
    note: s.note,
    reason: s.reason,
    can: s.what_i_can_do,
  }));
}

// For the schedule and the dashboard, where swaps are an extra: when they can't be
// read, the shifts still show.
export async function listActiveSwaps(): Promise<Swap[]> {
  try {
    return await listSwaps();
  } catch (e) {
    console.error("Couldn't read the swaps:", e);
    return [];
  }
}
