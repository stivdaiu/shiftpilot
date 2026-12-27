"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// "Team managers can approve their team's time off". Owner/HR only (RLS on companies too).
export async function saveManagersCanApprove(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("settings.company.approvals");
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr"))
    return { error: t("onlyOwnerHr") };
  const on = formData.get("managersCanApprove") === "on";

  const supabase = await createClient();
  const { error } = await supabase
    .from("companies")
    .update({ managers_can_approve: on })
    .eq("id", me.company.id);
  if (error) return { error: (await getTranslations("errors"))("saveFailed") };
  revalidatePath("/", "layout");
  return { message: on ? t("savedOn") : t("savedOff") };
}
