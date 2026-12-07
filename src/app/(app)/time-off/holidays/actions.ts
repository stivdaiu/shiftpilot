"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

const holidaySchema = z.object({
  day: z.iso.date("Choose a date"),
  name: z
    .string()
    .trim()
    .min(2, "Enter the holiday's name")
    .max(80, "Keep the name under 80 characters"),
});

// Owner/HR only. RLS checks this too: other roles get a permission error.
export async function addHoliday(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr"))
    return { error: "Only the owner or HR can change holidays." };

  const parsed = holidaySchema.safeParse({
    day: formData.get("day"),
    name: formData.get("name"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("company_holidays").insert({
    company_id: me.company.id,
    day: parsed.data.day,
    name: parsed.data.name,
  });
  if (error) {
    if (error.code === "23505")
      return { error: "There is already a holiday on that date." };
    return { error: "Couldn't save the holiday. Please try again." };
  }

  revalidatePath("/time-off", "layout");
  return { message: `Added ${parsed.data.name}.` };
}

export async function removeHoliday(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get("holidayId"));
  if (!id.success) return { error: "Holiday not found." };

  const supabase = await createClient();
  // RLS-blocked deletes return 0 rows instead of an error, so we ask for the deleted id back.
  const { data, error } = await supabase
    .from("company_holidays")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error || data.length === 0)
    return { error: "Couldn't remove the holiday." };

  revalidatePath("/time-off", "layout");
  return { message: "Removed." };
}
