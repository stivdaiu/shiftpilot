"use server";

import { revalidatePath } from "next/cache";
import { dbText } from "@/i18n/server";
import { after } from "next/server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { flushOutbox } from "@/lib/email/outbox";
import type { UIMessage } from "ai";
import { decideWithAi, outcomeMessage } from "@/lib/ai/leave-decider";
import { loadConversation, loadLatestConversation } from "@/lib/ai/history";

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
  const t = await getTranslations("timeOff.errors");
  const parsed = proposalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("proposalInvalid") };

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
        error.code === "P0001" ? await dbText(error.message) : t("sendFailed"),
    };
  }
  // Same as the form: ShiftPilot AI may decide right away.
  const outcome = await decideWithAi(requestId as string);
  after(flushOutbox);
  revalidatePath("/time-off", "layout");
  return {
    ok: true,
    status: outcome?.status ?? "pending",
    message: await outcomeMessage(outcome),
  };
}

// The assistant opens with the conversation this browser was in (after "New chat" that can be
// a new, empty one), or else the user's latest. Only their own messages, last 30 days.
export async function loadAssistantHistory(
  current?: string | null,
): Promise<{ conversationId: string | null; messages: UIMessage[] }> {
  try {
    const id = z.uuid().safeParse(current);
    if (id.success)
      return {
        conversationId: id.data,
        messages: await loadConversation(id.data),
      };
    return await loadLatestConversation();
  } catch {
    return { conversationId: null, messages: [] };
  }
}
