"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { buttonClasses } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { createDefaultTemplates } from "./actions";

// Empty state: no shift types yet. Adds Morning, Evening and Night.
export function DefaultTemplatesButton() {
  const t = useTranslations("schedule.page");
  const [state, action, pending] = useActionState<FormState, FormData>(
    () => createDefaultTemplates(),
    {},
  );
  return (
    <form action={action} className="flex flex-col items-start gap-3">
      <button type="submit" disabled={pending} className={buttonClasses()}>
        {pending ? t("adding") : t("addDefaults")}
      </button>
      <FormMessage error={state.error} />
    </form>
  );
}
