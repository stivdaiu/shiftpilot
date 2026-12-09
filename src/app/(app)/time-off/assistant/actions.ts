"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { decideWithAi, outcomeMessage } from "@/lib/ai/leave-decider";

const proposalSchema = z.object({
  leaveTypeId: z.uuid(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  note: z.string().trim().max(500).nullable(),
});

export type SendResult =
  | { ok: true; status: "approved" | "rejected" | "pending"; message: string }
  | { ok: false; error: string };

// The employee pressed "Send request" on the assistant's card.
// This is the same database function as the normal form, so every rule is checked again here.
export async function sendProposedLeave(input: unknown): Promise<SendResult> {
  const parsed = proposalSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: "This request is not valid any more. Ask the assistant again.",
    };

  const p = parsed.data;
  const supabase = await createClient();
  const { data: requestId, error } = await supabase.rpc("request_leave", {
    leave_type: p.leaveTypeId,
    from_day: p.startDate,
    to_day: p.endDate,
    request_note: p.note,
  });
  if (error) {
    return {
      ok: false,
      error:
        error.code === "P0001"
          ? error.message
          : "Couldn't send the request. Please try again.",
    };
  }
  // Same as the form: ShiftPilot AI may decide right away.
  const outcome = await decideWithAi(requestId as string);
  revalidatePath("/time-off", "layout");
  return {
    ok: true,
    status: outcome?.status ?? "pending",
    message: outcomeMessage(outcome),
  };
}
