"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { joinLoggedIn } from "./actions";
import type { FormState } from "@/app/(auth)/actions";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

export function JoinLoggedIn({
  token,
  companyName,
}: {
  token: string;
  companyName: string;
}) {
  const t = useTranslations("invite");
  const [state, formAction] = useActionState<FormState, FormData>(
    joinLoggedIn,
    {},
  );
  return (
    <form action={formAction} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage error={state.error} />
      <SubmitButton pendingText={t("joining")}>
        {t("join", { company: companyName })}
      </SubmitButton>
    </form>
  );
}
