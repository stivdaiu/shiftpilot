"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { login, type FormState } from "../actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

export default function LoginPage() {
  const t = useTranslations("auth");
  const [state, formAction] = useActionState<FormState, FormData>(login, {});

  return (
    <>
      <h1 className="type-display text-3xl">{t("login.title")}</h1>
      <p className="mt-2 text-muted">{t("login.intro")}</p>

      <form action={formAction} className="mt-8 flex flex-col gap-5">
        <Field
          label={t("email")}
          name="email"
          type="email"
          autoComplete="email"
          required
        />
        <Field
          label={t("password")}
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <FormMessage error={state.error} />
        <SubmitButton pendingText={t("login.pending")}>
          {t("login.submit")}
        </SubmitButton>
      </form>

      <p className="mt-8 text-sm text-muted">
        {t("login.newHere")}{" "}
        <Link
          href="/signup"
          className="font-semibold text-ink underline underline-offset-4"
        >
          {t("login.createAccount")}
        </Link>
      </p>
    </>
  );
}
