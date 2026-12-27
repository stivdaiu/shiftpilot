"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { Button } from "@/components/button";
import { requestHumanReview } from "./actions";

// Under a request ShiftPilot AI rejected: ask a person to look at it again.
export function ReviewButton({ requestId }: { requestId: string }) {
  const t = useTranslations("timeOff.review");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState<FormState, FormData>(
    requestHumanReview,
    {},
  );
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 text-sm font-semibold text-ink underline underline-offset-2 hover:text-muted"
      >
        {t("ask")}
      </button>
    );
  }

  return (
    <form action={action} className="mt-2 flex flex-col gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-ink">
          {t("comment")}{" "}
          <span className="font-normal text-muted">{tc("optional")}</span>
        </span>
        <input
          name="comment"
          maxLength={500}
          placeholder={t("placeholder")}
          className="h-10 rounded-md border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? tc("sending") : t("send")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setOpen(false)}
        >
          {tc("cancel")}
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
