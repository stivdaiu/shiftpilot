"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// "Team managers can approve their team's time off". Owner/HR only (RLS on companies too).
export async function saveManagersCanApprove(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr"))
    return { error: "Only the owner or HR can change this." };
  const on = formData.get("managersCanApprove") === "on";

  const supabase = await createClient();
  const { error } = await supabase
    .from("companies")
    .update({ managers_can_approve: on })
    .eq("id", me.company.id);
  if (error) return { error: "Couldn’t save. Please try again." };
  revalidatePath("/", "layout");
  return {
    message: on
      ? "Saved. Managers approve their own team’s time off."
      : "Saved. Only HR and the owner decide time off now.",
  };
}
