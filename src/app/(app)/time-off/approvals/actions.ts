"use server";

import { reportError } from "@/lib/sentry/report";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { errorText, dbText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { flushOutbox } from "@/lib/email/outbox";
import type { FormState } from "@/app/(auth)/actions";

// The messages are keys of "errors" in messages/*.json.
const decisionSchema = z.object({
  requestId: z.uuid("requestNotFound"),
  decision: z.enum(["approve", "reject"], "approveOrReject"),
  reason: z.string().trim().max(500, "reason500").optional(),
});

// Approve or reject. The database checks the rules again (right team, not your own, still waiting).
export async function decideLeave(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = decisionSchema.safeParse({
    requestId: formData.get("requestId"),
    decision: formData.get("decision"),
    reason: formData.get("reason")?.toString() || undefined,
  });
  if (!parsed.success)
    return { error: await errorText(parsed.error.issues[0].message) };

  const { requestId, decision, reason } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_leave", {
    request: requestId,
    approve: decision === "approve",
    reason: reason ?? null,
  });
  if (error) {
    if (
      error.code === "P0001" ||
      error.code === "P0002" ||
      error.code === "42501"
    )
      return { error: await dbText(error.message) };
    reportError("time_off", error);
    return { error: await errorText("generic") };
  }

  after(flushOutbox);
  revalidatePath("/time-off", "layout");
  const t = await getTranslations("timeOff.done");
  return { message: decision === "approve" ? t("approved") : t("rejected") };
}
// Change a decision ShiftPilot AI made (within 14 days). The database checks the rules again.
export async function overrideAiDecision(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = z
    .object({
      requestId: z.uuid("requestNotFound"),
      approve: z.enum(["true", "false"]),
    })
    .safeParse({
      requestId: formData.get("requestId"),
      approve: formData.get("approve"),
    });
  if (!parsed.success)
    return { error: await errorText(parsed.error.issues[0].message) };

  const supabase = await createClient();
  const { error } = await supabase.rpc("override_ai_decision", {
    request: parsed.data.requestId,
    approve: parsed.data.approve === "true",
    reason: null,
  });
  if (error) {
    if (
      error.code === "P0001" ||
      error.code === "P0002" ||
      error.code === "42501"
    )
      return { error: await dbText(error.message) };
    reportError("time_off", error);
    return { error: await errorText("generic") };
  }
  after(flushOutbox);
  revalidatePath("/time-off", "layout");
  const t = await getTranslations("timeOff.done");
  return { message: t("changed") };
}
