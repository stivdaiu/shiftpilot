"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

const aiSchema = z.object({
  enabled: z.boolean(),
  maxDays: z.coerce
    .number("Enter a number")
    .int("Use whole days")
    .min(1, "At least 1 day")
    .max(30, "At most 30 days"),
  minNoticeDays: z.coerce
    .number("Enter a number")
    .int("Use whole days")
    .min(0, "Can't be negative")
    .max(90, "At most 90 days"),
  maxTeamOffPct: z.coerce
    .number("Enter a number")
    .int("Use a whole number")
    .min(1, "At least 1%")
    .max(100, "At most 100%"),
  guidelines: z
    .string()
    .trim()
    .max(2000, "Keep the guidelines under 2000 characters"),
  aiTypes: z.array(z.uuid()),
});

export async function saveAiSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr"))
    return { error: "Only the owner or HR can change this." };

  const parsed = aiSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    maxDays: formData.get("maxDays"),
    minNoticeDays: formData.get("minNoticeDays"),
    maxTeamOffPct: formData.get("maxTeamOffPct"),
    guidelines: formData.get("guidelines") ?? "",
    aiTypes: formData.getAll("aiTypes"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const s = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("companies")
    .update({
      ai_approvals: s.enabled,
      ai_max_days: s.maxDays,
      ai_min_notice_days: s.minNoticeDays,
      ai_max_team_off_pct: s.maxTeamOffPct,
      ai_guidelines: s.guidelines || null,
    })
    .eq("id", me.company.id)
    .select("id");
  if (error || data.length === 0)
    return { error: "Couldn't save. Please try again." };

  // Which leave types the AI may decide: the ticked ones yes, the rest no.
  const { data: types } = await supabase.from("leave_types").select("id");
  const yes = (types ?? [])
    .filter((t) => s.aiTypes.includes(t.id))
    .map((t) => t.id);
  const no = (types ?? [])
    .filter((t) => !s.aiTypes.includes(t.id))
    .map((t) => t.id);
  const [a, b] = await Promise.all([
    yes.length
      ? supabase.from("leave_types").update({ ai_decides: true }).in("id", yes)
      : Promise.resolve({ error: null }),
    no.length
      ? supabase.from("leave_types").update({ ai_decides: false }).in("id", no)
      : Promise.resolve({ error: null }),
  ]);
  if (a.error || b.error)
    return {
      error: "Saved the settings, but not the leave types. Please try again.",
    };

  revalidatePath("/settings/company");
  return {
    message: s.enabled
      ? "Saved. ShiftPilot AI now decides new requests."
      : "Saved. AI approvals are off.",
  };
}
