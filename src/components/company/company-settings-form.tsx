"use client";

import { useActionState, useEffect, useRef } from "react";
import { COUNTRIES, WEEKDAYS, type CompanySettings } from "@/lib/company";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";

const selectClasses =
  "h-11 rounded-md border border-line bg-surface px-3 text-ink focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50 disabled:opacity-60";

const TIMEZONES = Intl.supportedValuesOf("timeZone");

type Props = {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: CompanySettings;
  submitLabel: string;
  pendingLabel: string;
  canEdit?: boolean;
  detectTimezone?: boolean; // on first setup, pre-select the browser's time zone
};

// The company settings form, used in setup step 2 and on the Settings page.
export function CompanySettingsForm({
  action,
  initial,
  submitLabel,
  pendingLabel,
  canEdit = true,
  detectTimezone = false,
}: Props) {
  const [state, formAction] = useActionState(action, {});
  const timezoneRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (
      detectTimezone &&
      timezoneRef.current &&
      TIMEZONES.includes(browserTz)
    ) {
      timezoneRef.current.value = browserTz;
    }
  }, [detectTimezone]);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <fieldset disabled={!canEdit} className="flex flex-col gap-6">
        <Field
          label="Company name"
          name="name"
          defaultValue={initial.name}
          required
        />

        <div className="grid gap-6 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">Country</span>
            <select
              name="countryCode"
              defaultValue={initial.countryCode}
              className={selectClasses}
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">Time zone</span>
            <select
              ref={timezoneRef}
              name="timezone"
              defaultValue={initial.timezone}
              className={selectClasses}
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replaceAll("_", " ")}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted">
              Shift times and reminders use this time zone.
            </span>
          </label>
        </div>

        <Field
          label="Holiday days per year"
          name="annualLeaveDays"
          type="number"
          min={0}
          max={60}
          defaultValue={initial.annualLeaveDays}
          hint="The default for new employees. Match it to your contracts and local labour law. You can change it per person."
          className="max-w-32"
          required
        />

        <div className="flex flex-col gap-2">
          <span
            className="text-sm font-semibold text-ink"
            id="working-days-label"
          >
            Working days
          </span>
          <div
            role="group"
            aria-labelledby="working-days-label"
            className="flex flex-wrap gap-2"
          >
            {WEEKDAYS.map((day) => (
              <label key={day.value} className="cursor-pointer">
                <input
                  type="checkbox"
                  name="workingDays"
                  value={day.value}
                  defaultChecked={initial.workingDays.includes(day.value)}
                  className="peer sr-only"
                />
                <span
                  title={day.long}
                  className={cn(
                    "type-condensed flex h-11 w-14 items-center justify-center rounded-md border text-base font-semibold transition",
                    "border-line bg-surface text-muted",
                    "peer-checked:border-ink peer-checked:bg-ink peer-checked:text-surface",
                    "peer-focus-visible:ring-2 peer-focus-visible:ring-amber peer-focus-visible:ring-offset-2",
                    "peer-disabled:cursor-not-allowed peer-disabled:opacity-60",
                  )}
                >
                  {day.short}
                </span>
              </label>
            ))}
          </div>
          <span className="text-xs text-muted">
            The days your business is open and needs staff.
          </span>
        </div>
      </fieldset>

      <FormMessage error={state.error} message={state.message} />
      {canEdit && (
        <div className="sm:max-w-56">
          <SubmitButton pendingText={pendingLabel}>{submitLabel}</SubmitButton>
        </div>
      )}
    </form>
  );
}
