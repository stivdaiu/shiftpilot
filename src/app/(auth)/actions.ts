"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authErrorText, errorText, rememberSavedLanguage } from "@/i18n/server";
import { rateLimit } from "@/lib/rate-limit";

export type FormState = { error?: string; message?: string; notice?: string };

// The messages are keys of auth.errors.
type AuthProblem = "fullName" | "email" | "password8" | "password";

const signupSchema = z.object({
  fullName: z.string().trim().min(2, "fullName"),
  email: z.email("email").transform((e) => e.toLowerCase()),
  password: z.string().min(8, "password8"),
});

const loginSchema = z.object({
  email: z.email("email").transform((e) => e.toLowerCase()),
  password: z.string().min(1, "password"),
});

export async function signup(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("auth");
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return {
      error: t(`errors.${parsed.error.issues[0].message as AuthProblem}`),
    };

  if (!(await rateLimit("signup")).ok)
    return { error: await errorText("tooManyTries") };

  const { fullName, email, password } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });
  if (error) return { error: await authErrorText(error) };

  // If email confirmation is ON, there's no session yet: ask them to check their inbox.
  if (!data.session) {
    return { message: t("signup.checkEmail") };
  }
  redirect("/onboarding");
}

export async function login(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("auth");
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return {
      error: t(`errors.${parsed.error.issues[0].message as AuthProblem}`),
    };

  if (!(await rateLimit("login")).ok)
    return { error: await errorText("tooManyTries") };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: t("login.wrong") };
  await rememberSavedLanguage();

  redirect("/dashboard");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
