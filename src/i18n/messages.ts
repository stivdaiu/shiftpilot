import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import it from "../../messages/it.json";
import type { Locale } from "@/i18n/locales";

// All texts of a language, for work that isn't part of someone's visit and so can't use
// getTranslations() (emails sent later, in the language of the person who gets them).
// Use with createTranslator({ locale, messages: messagesFor(locale), namespace }).
const MESSAGES = { en, sq, it };

export const messagesFor = (locale: Locale) => MESSAGES[locale];
