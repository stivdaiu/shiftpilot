import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import {
  fromAcceptLanguage,
  isLocale,
  LOCALE_COOKIE,
  type Locale,
} from "@/i18n/locales";

// The language of this request (no /sq/... addresses):
//   1. logged in -> the person's own setting (employees.language)
//   2. otherwise  -> the "sp-lang" cookie
//   3. otherwise  -> the browser's Accept-Language (sq / it / else en)
// It reads the request, so it only runs while a visit is being answered: the root layout
// keeps everything that uses it inside <Suspense> (cacheComponents).

// The logged-in person's language, or null (logged out, or the column isn't there yet).
const savedLanguage = cache(async (): Promise<Locale | null> => {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getClaims();
    if (!auth?.claims) return null;
    const { data } = await supabase
      .from("employees")
      .select("language")
      .eq("user_id", auth.claims.sub)
      .maybeSingle();
    return isLocale(data?.language) ? data.language : null;
  } catch {
    return null;
  }
});

// Steps 2 and 3: the language this browser uses, without looking at the person.
export async function browserLocale(): Promise<Locale> {
  const cookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(cookie)) return cookie;
  return fromAcceptLanguage((await headers()).get("accept-language"));
}

export const requestLocale = cache(async (): Promise<Locale> => {
  return (await savedLanguage()) ?? (await browserLocale());
});

// An explicit language (getTranslations({ locale })) wins, e.g. for the unsubscribe page.
export default getRequestConfig(async ({ locale: wanted }) => {
  const locale = isLocale(wanted) ? wanted : await requestLocale();
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    // Dates are plain days ("2026-12-21") read as midnight UTC, so they're shown in UTC
    // and never move a day. Times are already "08:00" strings.
    timeZone: "UTC",
  };
});
