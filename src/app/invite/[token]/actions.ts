"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  authErrorText,
  dbText,
  errorText,
  keepBrowserLanguage,
} from "@/i18n/server";
import { rateLimit } from "@/lib/rate-limit";
import type { FormState } from "@/app/(auth)/actions";

type Invite = { company_name: string; full_name: string; email: string };

async function loadInvite(token: string): Promise<Invite | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invite", { token });
  return (data as Invite[] | null)?.[0] ?? null;
}

// Joining (all three ways) counts against the invite limit.
const tooMany = async (): Promise<FormState | null> =>
  (await rateLimit("invite")).ok
    ? null
    : { error: await errorText("tooManyTries") };

async function accept(token: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_invite", { token });
  if (error) return { error: await dbText(error.message) };
  await keepBrowserLanguage();
  redirect("/dashboard");
}

// The messages are keys of auth.errors.
type JoinProblem = "fullName" | "password8" | "password";

async function problemText(message: string) {
  const t = await getTranslations("auth.errors");
  const known = ["fullName", "password8", "password"];
  return known.includes(message)
    ? t(message as JoinProblem)
    : (await getTranslations("errors"))("invalid");
}

const newAccountSchema = z.object({
  token: z.string().min(1),
  fullName: z.string().trim().min(2, "fullName").max(100),
  password: z.string().min(8, "password8"),
});

// New person: create the account with the invited email, then join.
export async function joinWithNewAccount(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = newAccountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return { error: await problemText(parsed.error.issues[0].message) };

  const limited = await tooMany();
  if (limited) return limited;
  const t = await getTranslations("invite.errors");
  const invite = await loadInvite(parsed.data.token);
  if (!invite) return { error: t("invalid") };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: invite.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName } },
  });
  if (error) {
    if (error.code === "user_already_exists") {
      return { error: t("exists") };
    }
    return { error: await authErrorText(error) };
  }
  if (!data.session) return { message: t("confirm") };

  return accept(parsed.data.token);
}

const existingSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(1, "password"),
});

// Person who already has a ShiftPilot account: log in, then join.
export async function joinWithExistingAccount(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = existingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return { error: await problemText(parsed.error.issues[0].message) };

  const limited = await tooMany();
  if (limited) return limited;
  const t = await getTranslations("invite.errors");
  const invite = await loadInvite(parsed.data.token);
  if (!invite) return { error: t("invalid") };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: invite.email,
    password: parsed.data.password,
  });
  if (error) return { error: t("wrongPassword") };

  return accept(parsed.data.token);
}

// Already logged in with the right email: just join.
export async function joinLoggedIn(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return (await tooMany()) ?? accept(formData.get("token")?.toString() ?? "");
}
