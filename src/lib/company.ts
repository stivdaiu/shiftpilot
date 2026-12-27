import { z } from "zod";
import { intlLocale, type Locale } from "@/i18n/locales";

// Countries offered in the setup. Add more any time (ISO 3166 two-letter codes).
// `name` is only a fallback: countryName() gives the name in the user's language.
export const COUNTRIES = [
  { code: "AL", name: "Albania" },
  { code: "XK", name: "Kosovo" },
  { code: "MK", name: "North Macedonia" },
  { code: "ME", name: "Montenegro" },
  { code: "GR", name: "Greece" },
  { code: "IT", name: "Italy" },
  { code: "DE", name: "Germany" },
  { code: "AT", name: "Austria" },
  { code: "CH", name: "Switzerland" },
  { code: "FR", name: "France" },
  { code: "ES", name: "Spain" },
  { code: "NL", name: "Netherlands" },
  { code: "GB", name: "United Kingdom" },
  { code: "IE", name: "Ireland" },
  { code: "US", name: "United States" },
] as const;

// "Albania" / "Shqipëri" / "Albania"
export function countryName(code: string, locale: Locale) {
  try {
    return (
      new Intl.DisplayNames(intlLocale(locale), { type: "region" }).of(code) ??
      code
    );
  } catch {
    return COUNTRIES.find((c) => c.code === code)?.name ?? code;
  }
}

export type CompanySettings = {
  name: string;
  countryCode: string;
  timezone: string;
  annualLeaveDays: number;
  workingDays: number[];
  managersCanApprove?: boolean; // false = only HR and the owner decide time off
};

function isValidTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// One set of rules for the form, used on the server. The database checks the same things again.
// The messages are keys of "errors" in messages/*.json.
export const companySettingsSchema = z.object({
  name: z.string().trim().min(2, "companyName").max(100),
  countryCode: z
    .string()
    .refine((code) => COUNTRIES.some((c) => c.code === code), "country"),
  timezone: z.string().refine(isValidTimezone, "timezone"),
  annualLeaveDays: z.coerce
    .number("daysRequired")
    .int("wholeDays")
    .min(0, "notNegative")
    .max(60, "days60"),
  workingDays: z
    .array(z.coerce.number().int().min(1).max(7))
    .min(1, "workingDays")
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
});

// Turns the submitted form into a plain object for the schema.
export function readCompanyForm(formData: FormData) {
  return {
    name: formData.get("name"),
    countryCode: formData.get("countryCode"),
    timezone: formData.get("timezone"),
    annualLeaveDays: formData.get("annualLeaveDays"),
    workingDays: formData.getAll("workingDays"),
  };
}
