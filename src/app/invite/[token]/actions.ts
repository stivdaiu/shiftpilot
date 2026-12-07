"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/(auth)/actions";

type Invite = { company_name: string; full_name: string; email: string };

async function loadInvite(token: string): Promise<Invite | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invite", { token });
  return (data as Invite[] | null)?.[0] ?? null;
}

async function accept(token: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_invite", { token });
  if (error) return { error: error.message };
  redirect("/dashboard");
}

const newAccountSchema = z.object({
  token: z.string().min(1),
  fullName: z.string().trim().min(2, "Enter your full name").max(100),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

// New person: create the account with the invited email, then join.
export async function joinWithNewAccount(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = newAccountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const invite = await loadInvite(parsed.data.token);
  if (!invite)
    return {
      error:
        "This invite link is invalid or has expired. Ask your manager for a new one.",
    };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: invite.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName } },
  });
  if (error) {
    if (error.code === "user_already_exists") {
      return {
        error:
          "This email already has an account. Choose “I already have an account” and log in.",
      };
    }
    return { error: error.message };
  }
  if (!data.session)
    return {
      message:
        "Check your email to confirm your account, then open this link again.",
    };

  return accept(parsed.data.token);
}

const existingSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(1, "Enter your password"),
});

// Person who already has a ShiftPilot account: log in, then join.
export async function joinWithExistingAccount(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = existingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const invite = await loadInvite(parsed.data.token);
  if (!invite)
    return {
      error:
        "This invite link is invalid or has expired. Ask your manager for a new one.",
    };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: invite.email,
    password: parsed.data.password,
  });
  if (error) return { error: "Wrong password" };

  return accept(parsed.data.token);
}

// Already logged in with the right email: just join.
export async function joinLoggedIn(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return accept(formData.get("token")?.toString() ?? "");
}
