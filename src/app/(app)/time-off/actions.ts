"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { flushOutbox } from "@/lib/email/outbox";
import { getCurrentEmployee } from "@/lib/auth";
import { leaveRequestSchema } from "@/lib/leave";
import { getBalance } from "@/lib/leave-server";
import type { FormState } from "@/app/(auth)/actions";
import { decideWithAi, outcomeMessage } from "@/lib/ai/leave-decider";

// Messages from the database rules (P0001) are written for people, so we show them as they are.
function friendly(error: { code?: string; message: string }) {
  if (error.code === "P0001" || error.code === "P0002") return error.message;
  if (error.code === "42501") return "You're not allowed to do this.";
  return "Something went wrong. Please try again.";
}

export type Preview = {
  days?: number;
  remaining?: number;
  year?: number;
  error?: string;
};

// Live preview for the form: working days in the range and what's left after.
export async function previewLeave(
  startDate: string,
  endDate: string,
  usesBalance: boolean,
): Promise<Preview> {
  const parsed = leaveRequestSchema.safeParse({
    leaveTypeId: crypto.randomUUID(),
    startDate,
    endDate,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("count_leave_days", {
    from_day: startDate,
    to_day: endDate,
  });
  if (error) return { error: friendly(error) };

  if (!usesBalance) return { days: data as number };
  const year = Number(startDate.slice(0, 4));
  const balance = await getBalance(null, year);
  return {
    days: data as number,
    remaining: balance.remaining - (data as number),
    year,
  };
}

export async function requestLeave(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await getCurrentEmployee();
  if (!me) return { error: "Please log in again." };

  const parsed = leaveRequestSchema.safeParse({
    leaveTypeId: formData.get("leaveTypeId"),
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
    note: formData.get("note")?.toString() || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const r = parsed.data;
  const supabase = await createClient();
  const { data: requestId, error } = await supabase.rpc("request_leave", {
    leave_type: r.leaveTypeId,
    from_day: r.startDate,
    to_day: r.endDate,
    request_note: r.note ?? null,
  });
  if (error) return { error: friendly(error) };

  // If HR turned on AI approvals, ShiftPilot AI decides now (or passes it to a person).
  const outcome = await decideWithAi(requestId as string);
  after(flushOutbox);

  revalidatePath("/time-off", "layout");
  return outcome?.status === "rejected"
    ? { notice: outcomeMessage(outcome) }
    : { message: outcomeMessage(outcome) };
}

export async function cancelLeave(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = formData.get("requestId")?.toString() ?? "";
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_leave", { request: id });
  if (error) return { error: friendly(error) };
  after(flushOutbox);
  revalidatePath("/time-off");
  return { message: "Request cancelled." };
}

// The employee asks a person to review a decision ShiftPilot AI made.
export async function requestHumanReview(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = formData.get("requestId")?.toString() ?? "";
  const comment =
    formData.get("comment")?.toString().trim().slice(0, 500) || null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_human_review", {
    request: id,
    comment,
  });
  if (error) return { error: friendly(error) };
  after(flushOutbox);
  revalidatePath("/time-off", "layout");
  return { message: "Sent to your manager for review." };
}

// The owner marks days off: approved right away, no balance, visible to everyone on the calendar.
export async function markDaysOff(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await getCurrentEmployee();
  if (!me || me.role !== "owner")
    return { error: "Only the owner can mark days off." };
  const from = formData.get("startDate")?.toString() ?? "";
  const to = formData.get("endDate")?.toString() || from;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
    return { error: "Choose the first and last day." };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("mark_days_off", {
    from_day: from,
    to_day: to,
    day_note: formData.get("note")?.toString().trim().slice(0, 500) || null,
  });
  if (error || !id)
    return {
      error: error ? friendly(error) : "Couldn't save. Please try again.",
    };
  revalidatePath("/time-off", "layout");
  return {
    message: "Marked as off. Everyone can see it on the team calendar.",
  };
}
