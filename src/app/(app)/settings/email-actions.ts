"use server";

import { revalidatePath } from "next/cache";
import { dbText } from "@/i18n/server";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/(auth)/actions";

// Which emails I want (migration 0023). The database only changes your own settings.
export async function saveEmailPrefs(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const on = (name: string) => formData.get(name) === "true";
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_email_prefs", {
    all_on: on("enabled"),
    want_time_off: on("timeOff"),
    want_approvals: on("approvals"),
    want_swaps: on("swaps"),
    want_schedule: on("schedule"),
  });
  if (error)
    return {
      error:
        error.code === "P0001"
          ? await dbText(error.message)
          : (await getTranslations("errors"))("saveFailed"),
    };
  revalidatePath("/settings");
  return {
    message: (await getTranslations("settings.account.details"))("saved"),
  };
}
