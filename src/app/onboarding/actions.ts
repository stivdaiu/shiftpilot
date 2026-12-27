"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { dbText, keepBrowserLanguage } from "@/i18n/server";
import { browserLocale } from "@/i18n/request";
import { nameCompanyDefaults } from "@/lib/defaults-server";
import type { FormState } from "@/app/(auth)/actions";

const schema = z.object({
  companyName: z.string().trim().min(2, "companyName").max(100),
  ownerName: z.string().trim().min(2, "ownerName").max(100),
});

export async function createCompany(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const problem = parsed.error.issues[0].message;
    return {
      error:
        problem === "ownerName"
          ? (await getTranslations("auth.errors"))("fullName")
          : (await getTranslations("errors"))(
              problem === "companyName" ? "companyName" : "invalid",
            ),
    };
  }

  const supabase = await createClient();
  // Calls the create_company() function from Step 2: creates the company
  // and makes the logged-in user its owner, in one transaction.
  const { error } = await supabase.rpc("create_company", {
    company_name: parsed.data.companyName,
    owner_name: parsed.data.ownerName,
  });
  if (error) return { error: await dbText(error.message) };
  await keepBrowserLanguage();
  await nameCompanyDefaults(await browserLocale());

  redirect("/onboarding/settings");
}
