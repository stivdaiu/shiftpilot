// The app's languages. No "server-only": the switcher and the helpers use these too.

export const LOCALES = ["sq", "en", "it"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

// Before login (and on a new device) the chosen language lives in this cookie.
export const LOCALE_COOKIE = "sp-lang";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year, in seconds

// Shown in the switcher in their own language.
export const LOCALE_NAMES: Record<Locale, string> = {
  sq: "Shqip",
  en: "English",
  it: "Italiano",
};

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (LOCALES as readonly string[]).includes(value);

// The tag for Intl. British English for "Monday 21 December" and 24-hour times.
export const intlLocale = (locale: Locale) =>
  locale === "en" ? "en-GB" : locale;

// The browser's Accept-Language header ("sq-AL,sq;q=0.9,en;q=0.8"): the first of our
// languages in the browser's order of preference. Anything else gets English.
export function fromAcceptLanguage(header: string | null): Locale {
  const wanted = (header ?? "")
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return {
        lang: tag.trim().slice(0, 2).toLowerCase(),
        q: q ? Number(q.trim().slice(2)) : 1,
        i,
      };
    })
    .filter((w) => w.lang && w.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  return wanted.map((w) => w.lang).find(isLocale) ?? DEFAULT_LOCALE;
}

// Runs in <head> before the first paint: <html lang> from the cookie. The document is
// prepared at build time, so the server can't set the attribute per visitor itself.
export const LANG_INIT_SCRIPT = `try { var m = document.cookie.match(/(?:^|; )${LOCALE_COOKIE}=(sq|en|it)(?:;|$)/); if (m) document.documentElement.lang = m[1]; } catch (e) {}`;
