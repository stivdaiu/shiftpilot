"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { createCompany } from "./actions";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

export function CompanyForm({ defaultName }: { defaultName: string }) {
  const t = useTranslations("onboarding.company");
  const [state, formAction] = useActionState<FormState, FormData>(
    createCompany,
    {},
  );

  return (
    <form action={formAction} className="mt-8 flex flex-col gap-5">
      <Field
        label={t("name")}
        name="companyName"
        placeholder="Café Tirana"
        required
      />
      <Field
        label={t("ownerName")}
        name="ownerName"
        defaultValue={defaultName}
        required
      />
      <FormMessage error={state.error} />
      <SubmitButton pendingText={t("pending")}>{t("submit")}</SubmitButton>
    </form>
  );
}
