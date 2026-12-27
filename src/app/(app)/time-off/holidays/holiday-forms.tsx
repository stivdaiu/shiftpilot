"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { addHoliday, removeHoliday } from "./actions";

type State = FormState & { sent?: number };

export function AddHolidayForm() {
  const t = useTranslations("timeOff.holidays");
  // `sent` changes after each saved holiday, which gives the fields a fresh start.
  const [state, action] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await addHoliday(prev, formData);
      return { ...result, sent: (prev.sent ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      <div
        key={state.sent ?? 0}
        className="grid gap-4 sm:grid-cols-[11rem_1fr]"
      >
        <Field label={t("date")} name="day" type="date" required />
        <Field
          label={t("name")}
          name="name"
          required
          maxLength={80}
          placeholder={t("namePlaceholder")}
        />
      </div>
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText={t("adding")}>{t("add")}</SubmitButton>
    </form>
  );
}

export function RemoveHolidayButton({
  holidayId,
  name,
}: {
  holidayId: string;
  name: string;
}) {
  const t = useTranslations("timeOff.holidays");
  const [state, action, pending] = useActionState<FormState, FormData>(
    removeHoliday,
    {},
  );
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="holidayId" value={holidayId} />
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
      <button
        type="submit"
        disabled={pending}
        aria-label={t("remove", { name })}
        className="rounded-md p-2 text-muted hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50 disabled:opacity-50"
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </form>
  );
}
