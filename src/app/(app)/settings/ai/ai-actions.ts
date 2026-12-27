"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// The messages are keys of settings.ai.errors.
const aiSchema = z.object({
  enabled: z.boolean(),
  maxDays: z.coerce
    .number("number")
    .int("wholeDays")
    .min(1, "min1Day")
    .max(30, "max30Days"),
  minNoticeDays: z.coerce
    .number("number")
    .int("wholeDays")
    .min(0, "notNegative")
    .max(90, "max90Days"),
  maxTeamOffPct: z.coerce
    .number("number")
    .int("wholeNumber")
    .min(1, "min1Pct")
    .max(100, "max100Pct"),
  guidelines: z.string().trim().max(2000, "guidelines2000"),
  aiTypes: z.array(z.uuid()),
});

export async function saveAiSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("settings");
  const te = await getTranslations("errors");
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr"))
    return { error: t("company.approvals.onlyOwnerHr") };

  const parsed = aiSchema.safeParse({
    enabled: formData.get("enabled") === "on",
    maxDays: formData.get("maxDays"),
    minNoticeDays: formData.get("minNoticeDays"),
    maxTeamOffPct: formData.get("maxTeamOffPct"),
    guidelines: formData.get("guidelines") ?? "",
    aiTypes: formData.getAll("aiTypes"),
  });
  if (!parsed.success) {
    const key = `ai.errors.${parsed.error.issues[0].message}`;
    const has = t.has as (key: string) => boolean;
    return { error: has(key) ? t(key as "ai.errors.number") : te("invalid") };
  }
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
  if (error || data.length === 0) return { error: te("saveFailed") };

  // Which leave types the AI may decide: the ticked ones yes, the rest no.
  const { data: types } = await supabase.from("leave_types").select("id");
  const yes = (types ?? [])
    .filter((lt) => s.aiTypes.includes(lt.id))
    .map((lt) => lt.id);
  const no = (types ?? [])
    .filter((lt) => !s.aiTypes.includes(lt.id))
    .map((lt) => lt.id);
  const [a, b] = await Promise.all([
    yes.length
      ? supabase.from("leave_types").update({ ai_decides: true }).in("id", yes)
      : Promise.resolve({ error: null }),
    no.length
      ? supabase.from("leave_types").update({ ai_decides: false }).in("id", no)
      : Promise.resolve({ error: null }),
  ]);
  if (a.error || b.error) return { error: t("ai.errors.typesNotSaved") };

  revalidatePath("/settings/company");
  return {
    message: s.enabled ? t("ai.savedOn") : t("ai.savedOff"),
  };
}
