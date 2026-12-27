import "server-only";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { browserLocale } from "@/i18n/request";
import { isLocale } from "@/i18n/locales";
import { rememberLanguage } from "@/i18n/actions";
import { dbErrorText, type DbTranslator } from "@/lib/db-text";

// The "db" messages as a plain translator, for src/lib/db-text.ts.
export async function dbTranslator() {
  return (await getTranslations("db")) as unknown as DbTranslator;
}

// An error from Supabase sign-up, by its code; other errors show Supabase's own text.
const AUTH_CODES = [
  "user_already_exists",
  "weak_password",
  "email_address_invalid",
  "over_email_send_rate_limit",
  "signup_disabled",
] as const;
export async function authErrorText(error: { code?: string; message: string }) {
  const code = AUTH_CODES.find((c) => c === error.code);
  if (!code) return error.message;
  return (await getTranslations("auth.errors"))(code);
}

// A database error message (P0001 and the like) in the user's language. Messages it
// doesn't know (and names, dates in them) are rewritten where it can, else shown as they are.
export async function dbText(message: string) {
  return dbErrorText(message, await dbTranslator(), await getLocale());
}

// The forms' zod messages are keys of "errors" in messages/*.json (e.g. "fullName").
// This gives the sentence in the user's language; zod's own messages (no key) become
// a general "Check this field".
export async function errorText(key: string) {
  const t = await getTranslations("errors");
  const has = t.has as (key: string) => boolean;
  return has(key) ? t(key as "invalid") : t("invalid");
}

// Someone new in a company (they made it, or accepted an invite) starts with the
// language they were using, not the database's default "en". Not saving it isn't
// worth an error: they can choose it again in the corner.
export async function keepBrowserLanguage() {
  const supabase = await createClient();
  await supabase.rpc("set_my_language", { lang: await browserLocale() });
}

// After logging in: the cookie follows the person's saved language, so the pages
// before login (and after logging out) use it too.
export async function rememberSavedLanguage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return;
  const { data } = await supabase
    .from("employees")
    .select("language")
    .eq("user_id", auth.claims.sub)
    .maybeSingle();
  if (isLocale(data?.language)) await rememberLanguage(data.language);
}
