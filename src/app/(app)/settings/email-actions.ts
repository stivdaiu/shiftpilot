"use server";

import { revalidatePath } from "next/cache";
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
          ? error.message
          : "Couldn't save. Please try again.",
    };
  revalidatePath("/settings");
  return { message: "Saved." };
}
