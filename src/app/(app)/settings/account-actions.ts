"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/(auth)/actions";

// Name and phone. The database function changes only these two fields, and only your own.
export async function updateMyProfile(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = z
    .object({
      fullName: z
        .string()
        .trim()
        .min(2, "Enter your full name")
        .max(100, "Keep your name under 100 characters"),
      phone: z.string().trim().max(20, "Phone number is too long"),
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
        error.code === "P0001"
          ? error.message
          : "Couldn't save. Please try again.",
    };

  revalidatePath("/", "layout"); // the name also shows in the menu
  return { message: "Saved." };
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z
      .string()
      .min(8, "The new password must be at least 8 characters")
      .max(72, "The new password is too long"),
    confirm: z.string(),
  })
  .refine((p) => p.next === p.confirm, {
    message: "The new passwords don't match",
    path: ["confirm"],
  })
  .refine((p) => p.next !== p.current, {
    message: "Choose a password you haven't used here",
    path: ["next"],
  });

// Change password. We check the current one first, so someone at an unlocked
// computer can't change it.
export async function changePassword(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = passwordSchema.safeParse({
    current: formData.get("current") ?? "",
    next: formData.get("next") ?? "",
    confirm: formData.get("confirm") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const email = auth?.claims?.email as string | undefined;
  if (!email) return { error: "Please log in again." };

  const { error: wrong } = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.current,
  });
  if (wrong) return { error: "Your current password is not right." };

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.next,
  });
  if (error)
    return { error: "Couldn't change the password. Please try again." };
  return { message: "Password changed." };
}

// Log out on every phone and computer (for example after losing a phone).
export async function signOutEverywhere() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login");
}
