"use server";

import { reportError } from "@/lib/sentry/report";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { errorText, dbText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { flushOutbox } from "@/lib/email/outbox";
import { getCurrentEmployee } from "@/lib/auth";
import { leaveRequestSchema } from "@/lib/leave";
import { getBalance } from "@/lib/leave-server";
import type { FormState } from "@/app/(auth)/actions";
import { decideWithAi, outcomeMessage } from "@/lib/ai/leave-decider";

// Messages from the database rules (P0001) are written for people: shown in the user's language.
async function friendly(error: { code?: string; message: string }) {
  if (error.code === "P0001" || error.code === "P0002")
    return dbText(error.message);
  const t = await getTranslations("errors");
  if (error.code === "42501") return t("notAllowed");
  reportError("time_off", error);
  return t("generic");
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
  if (!parsed.success)
    return { error: await errorText(parsed.error.issues[0].message) };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("count_leave_days", {
    from_day: startDate,
    to_day: endDate,
  });
  if (error) return { error: await friendly(error) };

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
  if (!me) return { error: await errorText("loginAgain") };

  const parsed = leaveRequestSchema.safeParse({
    leaveTypeId: formData.get("leaveTypeId"),
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
    note: formData.get("note")?.toString() || undefined,
  });
  if (!parsed.success)
    return { error: await errorText(parsed.error.issues[0].message) };

  const r = parsed.data;
  const supabase = await createClient();
  const { data: requestId, error } = await supabase.rpc("request_leave", {
    leave_type: r.leaveTypeId,
    from_day: r.startDate,
    to_day: r.endDate,
    request_note: r.note ?? null,
  });
  if (error) return { error: await friendly(error) };

  // If HR turned on AI approvals, ShiftPilot AI decides now (or passes it to a person).
  const outcome = await decideWithAi(requestId as string);
  after(flushOutbox);

  revalidatePath("/time-off", "layout");
  return outcome?.status === "rejected"
    ? { notice: await outcomeMessage(outcome) }
    : { message: await outcomeMessage(outcome) };
}

export async function cancelLeave(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = formData.get("requestId")?.toString() ?? "";
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_leave", { request: id });
  if (error) return { error: await friendly(error) };
  after(flushOutbox);
  revalidatePath("/time-off");
  const t = await getTranslations("timeOff.done");
  return { message: t("cancelled") };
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
  if (error) return { error: await friendly(error) };
  after(flushOutbox);
  revalidatePath("/time-off", "layout");
  const t = await getTranslations("timeOff.done");
  return { message: t("reviewSent") };
}

// The owner marks days off: approved right away, no balance, visible to everyone on the calendar.
export async function markDaysOff(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("timeOff");
  const me = await getCurrentEmployee();
  if (!me || me.role !== "owner") return { error: t("errors.ownerOnly") };
  const from = formData.get("startDate")?.toString() ?? "";
  const to = formData.get("endDate")?.toString() || from;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
    return { error: t("errors.firstAndLast") };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("mark_days_off", {
    from_day: from,
    to_day: to,
    day_note: formData.get("note")?.toString().trim().slice(0, 500) || null,
  });
  if (error || !id)
    return {
      error: error ? await friendly(error) : await errorText("saveFailed"),
    };
  revalidatePath("/time-off", "layout");
  return { message: t("done.markedOff") };
}
