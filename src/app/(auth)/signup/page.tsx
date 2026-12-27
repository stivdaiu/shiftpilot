"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { signup, type FormState } from "../actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

export default function SignupPage() {
  const t = useTranslations("auth");
  const [state, formAction] = useActionState<FormState, FormData>(signup, {});

  return (
    <>
      <h1 className="type-display text-3xl">{t("signup.title")}</h1>
      <p className="mt-2 text-muted">{t("signup.intro")}</p>

      <form action={formAction} className="mt-8 flex flex-col gap-5">
        <Field
          label={t("fullName")}
          name="fullName"
          autoComplete="name"
          required
        />
        <Field
          label={t("signup.workEmail")}
          name="email"
          type="email"
          autoComplete="email"
          required
        />
        <Field
          label={t("password")}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          hint={t("min8Hint")}
          required
        />
        <FormMessage error={state.error} message={state.message} />
        <SubmitButton pendingText={t("signup.pending")}>
          {t("signup.submit")}
        </SubmitButton>
      </form>

      <p className="mt-8 text-sm text-muted">
        {t("signup.haveAccount")}{" "}
        <Link
          href="/login"
          className="font-semibold text-ink underline underline-offset-4"
        >
          {t("signup.logIn")}
        </Link>
      </p>
    </>
  );
}
