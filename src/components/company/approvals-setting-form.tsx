"use client";

import { useActionState } from "react";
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
          className="mt-0.5 size-4 shrink-0 accent-[#16223a]"
        />
        <span>
          <span className="block font-semibold text-ink">
            Team managers can approve their team’s time off
          </span>
          <span className="mt-0.5 block text-sm text-muted">
            When this is off, managers still see their team’s time off, but only
            HR and the owner decide. ShiftPilot AI decides clear cases either
            way (if it’s on in AI settings).
          </span>
        </span>
      </label>
      <FormMessage error={state.error} message={state.message} />
      <div className="sm:max-w-56">
        <SubmitButton pendingText="Saving…">Save</SubmitButton>
      </div>
    </form>
  );
}
