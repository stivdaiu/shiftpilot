"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { dbText } from "@/i18n/server";
import {
  isLocale,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  type Locale,
} from "@/i18n/locales";

// Remembers a language in the cookie (for this browser, also before login) and, when
// logged in, on the person (every device). The database only changes their own.
export async function setLanguage(lang: Locale): Promise<{ error?: string }> {
  if (!isLocale(lang)) return { error: "unknown language" };
  await rememberLanguage(lang);

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return {};
  const { error } = await supabase.rpc("set_my_language", { lang });
  // 42501: logged in, but not in a company yet (onboarding): the cookie is enough
  if (error && error.code !== "42501")
    return { error: await dbText(error.message) };
  return {};
}

export async function rememberLanguage(lang: Locale) {
  (await cookies()).set(LOCALE_COOKIE, lang, {
    maxAge: LOCALE_COOKIE_MAX_AGE,
    path: "/",
    sameSite: "lax",
  });
}
