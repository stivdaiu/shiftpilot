import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CompanySettings } from "@/lib/company";

// Loads the settings of the logged-in user's company. RLS only returns their own company.
export async function getCompanySettings(
  companyId: string,
): Promise<CompanySettings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("companies")
    .select(
      "name, country_code, timezone, annual_leave_days, working_days, managers_can_approve",
    )
    .eq("id", companyId)
    .single();

  if (error) throw new Error(error.message);
  return {
    name: data.name,
    countryCode: data.country_code,
    timezone: data.timezone,
    annualLeaveDays: data.annual_leave_days,
    workingDays: data.working_days,
    managersCanApprove: data.managers_can_approve,
  };
}
