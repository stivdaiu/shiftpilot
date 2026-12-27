"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { saveManagersCanApprove } from "@/app/(app)/settings/company/approvals-actions";

// Who decides time off: managers for their own team (default), or only HR and the owner.
export function ApprovalsSettingForm({
  managersCanApprove,
}: {
  managersCanApprove: boolean;
}) {
  const t = useTranslations("settings.company.approvals");
  const tc = useTranslations("common");
  const [state, action] = useActionState<FormState, FormData>(
    saveManagersCanApprove,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex cursor-pointer gap-3 rounded-lg border border-line bg-canvas p-4 has-[:checked]:border-ink has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-amber/50">
        <input
          type="checkbox"
          name="managersCanApprove"
          defaultChecked={managersCanApprove}
          className="mt-0.5 size-4 shrink-0 accent-ink"
        />
        <span>
          <span className="block font-semibold text-ink">{t("label")}</span>
          <span className="mt-0.5 block text-sm text-muted">{t("hint")}</span>
        </span>
      </label>
      <FormMessage error={state.error} message={state.message} />
      <div className="sm:max-w-56">
        <SubmitButton pendingText={tc("saving")}>{tc("save")}</SubmitButton>
      </div>
    </form>
  );
}
