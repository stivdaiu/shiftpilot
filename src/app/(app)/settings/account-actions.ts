"use server";

import { revalidatePath } from "next/cache";
import { dbText } from "@/i18n/server";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/(auth)/actions";

// Name and phone. The database function changes only these two fields, and only your own.
export async function updateMyProfile(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("settings.account.details");
  const te = await getTranslations("errors");
  const parsed = z
    .object({
      fullName: z.string().trim().min(2, t("enterName")).max(100, t("name100")),
      phone: z.string().trim().max(20, te("phoneLong")),
    })
    .safeParse({
      fullName: formData.get("fullName") ?? "",
      phone: formData.get("phone") ?? "",
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_profile", {
    new_name: parsed.data.fullName,
    new_phone: parsed.data.phone || null,
  });
  if (error)
    return {
      error:
        error.code === "P0001" ? await dbText(error.message) : te("saveFailed"),
    };

  revalidatePath("/", "layout"); // the name also shows in the menu
  return { message: t("saved") };
}

// The messages are keys of settings.account.password.
const passwordSchema = z
  .object({
    current: z.string().min(1, "enterCurrent"),
    next: z.string().min(8, "min8").max(72, "tooLong"),
    confirm: z.string(),
  })
  .refine((p) => p.next === p.confirm, {
    message: "noMatch",
    path: ["confirm"],
  })
  .refine((p) => p.next !== p.current, {
    message: "reused",
    path: ["next"],
  });
type PasswordProblem =
  "enterCurrent" | "min8" | "tooLong" | "noMatch" | "reused";

// Change password. We check the current one first, so someone at an unlocked
// computer can't change it.
export async function changePassword(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("settings.account.password");
  const parsed = passwordSchema.safeParse({
    current: formData.get("current") ?? "",
    next: formData.get("next") ?? "",
    confirm: formData.get("confirm") ?? "",
  });
  if (!parsed.success)
    return { error: t(parsed.error.issues[0].message as PasswordProblem) };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const email = auth?.claims?.email as string | undefined;
  if (!email) return { error: (await getTranslations("errors"))("loginAgain") };

  const { error: wrong } = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.current,
  });
  if (wrong) return { error: t("wrong") };

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.next,
  });
  if (error) return { error: t("failed") };
  return { message: t("changed") };
}

// Log out on every phone and computer (for example after losing a phone).
export async function signOutEverywhere() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login");
}
