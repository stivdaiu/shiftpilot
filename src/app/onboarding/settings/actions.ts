"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import { companySettingsSchema, readCompanyForm } from "@/lib/company";
import type { FormState } from "@/app/(auth)/actions";

// Saves company settings. Used by setup step 2 and by the Settings page.
// The database (RLS) only allows owners and HR to update their own company.
async function updateCompany(
  formData: FormData,
  markOnboarded: boolean,
): Promise<FormState | null> {
  const employee = await getCurrentEmployee();
  if (!employee) return { error: "Create your company first." };

  const parsed = companySettingsSchema.safeParse(readCompanyForm(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const s = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("companies")
    .update({
      name: s.name,
      country_code: s.countryCode,
      timezone: s.timezone,
      annual_leave_days: s.annualLeaveDays,
      working_days: s.workingDays,
      ...(markOnboarded && { onboarded: true }),
    })
    .eq("id", employee.company.id)
    .select("id");

  if (error) return { error: error.message };
  // RLS doesn't raise an error when a row is blocked; it just updates nothing.
  if (!data?.length)
    return { error: "Only owners and HR can change company settings." };

  revalidatePath("/", "layout");
  return null;
}

export async function finishSetup(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await updateCompany(formData, true);
  if (result) return result;
  redirect("/dashboard");
}

export async function saveSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await updateCompany(formData, false);
  return result ?? { message: "Settings saved." };
}
