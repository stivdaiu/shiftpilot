"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { Button } from "@/components/button";
import { decideLeave } from "./actions";

export function DecisionForm({
  requestId,
  firstName,
}: {
  requestId: string;
  firstName: string;
}) {
  const t = useTranslations("timeOff.decision");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState<FormState, FormData>(
    decideLeave,
    {},
  );

  return (
    <form
      action={action}
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <label className="flex flex-1 flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">
          {t("message", { name: firstName })}{" "}
          <span className="font-normal text-muted">{tc("optional")}</span>
        </span>
        <input
          name="reason"
          maxLength={500}
          placeholder={t("placeholder")}
          className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
      </label>
      <div className="flex gap-2">
        <Button
          type="submit"
          name="decision"
          value="reject"
          variant="secondary"
          disabled={pending}
          className="flex-1 sm:flex-none"
        >
          {t("reject")}
        </Button>
        <Button
          type="submit"
          name="decision"
          value="approve"
          disabled={pending}
          className="flex-1 sm:flex-none"
        >
          {t("approve")}
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger sm:basis-full">
          {state.error}
        </p>
      )}
    </form>
  );
}
