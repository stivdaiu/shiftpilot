"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { overrideAiDecision } from "./actions";

// "Change to approved / rejected" under a decision ShiftPilot AI made.
export function ChangeAiDecision({
  requestId,
  approved,
}: {
  requestId: string;
  approved: boolean;
}) {
  const t = useTranslations("timeOff.decision");
  const [state, action, pending] = useActionState<FormState, FormData>(
    overrideAiDecision,
    {},
  );
  return (
    <form action={action} className="mt-1">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="approve" value={approved ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending}
        className="text-xs font-semibold text-ink underline underline-offset-2 hover:text-muted disabled:opacity-50"
      >
        {pending ? t("changing") : approved ? t("toRejected") : t("toApproved")}
      </button>
      {state.error && (
        <span role="alert" className="block text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}
