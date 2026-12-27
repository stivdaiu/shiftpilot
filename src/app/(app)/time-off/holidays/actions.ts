"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { errorText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// The messages are keys of "errors" in messages/*.json.
const holidaySchema = z.object({
  day: z.iso.date("chooseDate"),
  name: z.string().trim().min(2, "holidayName").max(80, "name80"),
});

// Owner/HR only. RLS checks this too: other roles get a permission error.
export async function addHoliday(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("timeOff.holidays");
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr"))
    return { error: t("ownerOrHr") };

  const parsed = holidaySchema.safeParse({
    day: formData.get("day"),
    name: formData.get("name"),
  });
  if (!parsed.success)
    return { error: await errorText(parsed.error.issues[0].message) };

  const supabase = await createClient();
  const { error } = await supabase.from("company_holidays").insert({
    company_id: me.company.id,
    day: parsed.data.day,
    name: parsed.data.name,
  });
  if (error) {
    if (error.code === "23505") return { error: t("duplicate") };
    return { error: t("saveFailed") };
  }

  revalidatePath("/time-off", "layout");
  return { message: t("added", { name: parsed.data.name }) };
}

export async function removeHoliday(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("timeOff.holidays");
  const id = z.uuid().safeParse(formData.get("holidayId"));
  if (!id.success) return { error: t("notFound") };

  const supabase = await createClient();
  // RLS-blocked deletes return 0 rows instead of an error, so we ask for the deleted id back.
  const { data, error } = await supabase
    .from("company_holidays")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error || data.length === 0) return { error: t("removeFailed") };

  revalidatePath("/time-off", "layout");
  return { message: t("removed") };
}
