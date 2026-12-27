import type { Locale } from "@/i18n/locales";
import type en from "../../messages/en.json";

// Typed languages and message keys: t("nav.overview") is checked by TypeScript.
// en.json is the source; sq.json and it.json have the same keys (scripts/check-messages.mjs).
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof en;
  }
}
