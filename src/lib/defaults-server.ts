import "server-only";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import type { Locale } from "@/i18n/locales";

// The database gives a new company default names in English: leave types and public
// holidays (when the company is made, and when its country is set), and the default
// shift types. Right after that, they're renamed into the language of the person who
// made them. Only names that are still exactly the English default change, so nothing a
// company already renamed is touched. After that they're the company's own data.

const LEAVE_TYPES = {
  "Annual leave": "annual",
  "Sick leave": "sick",
  "Unpaid leave": "unpaid",
} as const;

const SHIFTS = {
  Morning: "morning",
  Evening: "evening",
  Night: "night",
} as const;

const HOLIDAYS = {
  "New Year's Day": "newYear",
  "New Year Holiday": "newYearHoliday",
  "Summer Day": "summer",
  "Eid al-Fitr (Bajrami i Madh)": "fitr",
  "Nevruz Day": "nevruz",
  "Catholic Easter": "catholicEaster",
  "Orthodox Easter": "orthodoxEaster",
  "International Workers' Day": "workers",
  "Eid al-Adha (Kurban Bajrami)": "adhaFull",
  "Eid al-Adha": "adha",
  "Mother Teresa Day": "teresa",
  "Alphabet Day": "alphabet",
  "Independence Day": "independence",
  "Liberation Day": "liberation",
  "National Youth Day": "youth",
  "Christmas Day": "christmas",
} as const;

type Table = "leave_types" | "shift_templates" | "company_holidays";

// Renames each default name; problems (e.g. no right to edit) leave the English name.
async function rename(table: Table, names: Map<string, string>) {
  const supabase = await createClient();
  await Promise.all(
    [...names].map(([from, to]) =>
      supabase.from(table).update({ name: to }).eq("name", from),
    ),
  );
}

// After a company is made or its country is set: leave types and holidays.
// `locale`: when it isn't the language of this visit yet (a company just made).
export async function nameCompanyDefaults(locale?: Locale) {
  const lang = locale ?? (await getLocale());
  if (lang === "en") return;
  const t = await getTranslations({ locale: lang, namespace: "defaults" });
  await rename(
    "leave_types",
    new Map(
      Object.entries(LEAVE_TYPES).map(([en, key]) => [
        en,
        t(`leaveTypes.${key}`),
      ]),
    ),
  );
  const holidays = new Map<string, string>();
  for (const [en, key] of Object.entries(HOLIDAYS)) {
    const name = t(`holidays.${key}`);
    holidays.set(en, name);
    holidays.set(`${en} (day off)`, t("holidays.dayOff", { name }));
  }
  await rename("company_holidays", holidays);
}

// After "Add the usual shift types".
export async function nameDefaultShifts() {
  if ((await getLocale()) === "en") return;
  const t = await getTranslations("defaults");
  await rename(
    "shift_templates",
    new Map(
      Object.entries(SHIFTS).map(([en, key]) => [en, t(`shifts.${key}`)]),
    ),
  );
}
