"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/(auth)/actions";

const schema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters")
    .max(100),
  ownerName: z.string().trim().min(2, "Enter your full name").max(100),
});

export async function createCompany(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  // Calls the create_company() function from Step 2: creates the company
  // and makes the logged-in user its owner, in one transaction.
  const { error } = await supabase.rpc("create_company", {
    company_name: parsed.data.companyName,
    owner_name: parsed.data.ownerName,
  });
  if (error) return { error: error.message };

  redirect("/onboarding/settings");
}
