import { z } from "zod";

// Countries offered in the setup. Add more any time (ISO 3166 two-letter codes).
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

// ISO weekday numbers, the same as in the database: 1 = Monday ... 7 = Sunday.
export const WEEKDAYS = [
  { value: 1, short: "Mon", long: "Monday" },
  { value: 2, short: "Tue", long: "Tuesday" },
  { value: 3, short: "Wed", long: "Wednesday" },
  { value: 4, short: "Thu", long: "Thursday" },
  { value: 5, short: "Fri", long: "Friday" },
  { value: 6, short: "Sat", long: "Saturday" },
  { value: 7, short: "Sun", long: "Sunday" },
] as const;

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
export const companySettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters")
    .max(100),
  countryCode: z
    .string()
    .refine(
      (code) => COUNTRIES.some((c) => c.code === code),
      "Choose a country",
    ),
  timezone: z.string().refine(isValidTimezone, "Choose a valid time zone"),
  annualLeaveDays: z.coerce
    .number("Enter a number of days")
    .int("Use whole days")
    .min(0, "Can't be negative")
    .max(60, "Maximum is 60 days"),
  workingDays: z
    .array(z.coerce.number().int().min(1).max(7))
    .min(1, "Choose at least one working day")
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
