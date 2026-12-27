"use client";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { Select } from "@/components/select";
import { setLanguage } from "@/i18n/actions";
import { LOCALE_NAMES, LOCALES, isLocale } from "@/i18n/locales";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import {
  changePassword,
  updateMyProfile,
} from "@/app/(app)/settings/account-actions";

export function ProfileForm({
  fullName,
  phone,
  email,
}: {
  fullName: string;
  phone: string | null;
  email: string;
}) {
  const t = useTranslations("settings.account.details");
  const tc = useTranslations("common");
  const [state, action] = useActionState<FormState, FormData>(
    updateMyProfile,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t("fullName")}
          name="fullName"
          defaultValue={fullName}
          required
          maxLength={100}
          autoComplete="name"
        />
        <Field
          label={t("phone")}
          name="phone"
          type="tel"
          defaultValue={phone ?? ""}
          maxLength={20}
          autoComplete="tel"
          placeholder="+355 69 123 4567"
        />
      </div>
      <Field
        label={t("email")}
        name="email"
        type="email"
        value={email}
        readOnly
        hint={t("emailHint")}
      />
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText={tc("saving")}>{tc("save")}</SubmitButton>
    </form>
  );
}

type State = FormState & { done?: number };

// Same as the switcher in the corner: the cookie, the person, then a refresh.
export function LanguageForm() {
  const t = useTranslations("settings.account.language");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Select
      label={t("label")}
      value={locale}
      disabled={pending}
      onChange={(e) => {
        const lang = e.target.value;
        if (!isLocale(lang)) return;
        startTransition(async () => {
          await setLanguage(lang);
          router.refresh();
        });
      }}
    >
      {LOCALES.map((l) => (
        <option key={l} value={l} lang={l}>
          {LOCALE_NAMES[l]}
        </option>
      ))}
    </Select>
  );
}

export function PasswordForm() {
  const t = useTranslations("settings.account.password");
  // `done` changes after a successful change, which empties the fields.
  const [state, action] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await changePassword(prev, formData);
      return { ...result, done: (prev.done ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-5">
      <div key={state.done ?? 0} className="grid gap-4 sm:grid-cols-3">
        <Field
          label={t("current")}
          name="current"
          type="password"
          required
          autoComplete="current-password"
        />
        <Field
          label={t("next")}
          name="next"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          hint={t("nextHint")}
        />
        <Field
          label={t("confirm")}
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText={t("pending")}>{t("submit")}</SubmitButton>
    </form>
  );
}
