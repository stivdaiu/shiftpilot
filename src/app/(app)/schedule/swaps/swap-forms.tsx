"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { answerSwap, cancelSwap, decideSwap } from "./actions";

// The buttons on a swap row. After a change the page reloads its lists by itself.

export function AnswerForm({ id }: { id: string }) {
  const t = useTranslations("swaps.forms");
  const [state, action, pending] = useActionState<FormState, FormData>(
    answerSwap,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-2">
        <Button
          type="submit"
          name="answer"
          value="accept"
          disabled={pending}
          className="flex-1 sm:flex-none"
        >
          {t("accept")}
        </Button>
        <Button
          type="submit"
          name="answer"
          value="decline"
          variant="secondary"
          disabled={pending}
          className="flex-1 sm:flex-none"
        >
          {t("decline")}
        </Button>
      </div>
      <FormMessage error={state.error} message={state.message} />
    </form>
  );
}

export function DecideForm({ id }: { id: string }) {
  const t = useTranslations("swaps.forms");
  const tc = useTranslations("common");
  const [reason, setReason] = useState(""); // kept when the database says no
  const [state, action, pending] = useActionState<FormState, FormData>(
    decideSwap,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="text-sm font-semibold text-ink">
            {t("reason")}{" "}
            <span className="font-normal text-muted">{tc("optional")}</span>
          </span>
          <input
            name="reason"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("reasonPlaceholder")}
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
      </div>
      <FormMessage error={state.error} />
    </form>
  );
}

export function CancelSwapForm({ id }: { id: string }) {
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState<FormState, FormData>(
    cancelSwap,
    {},
  );
  return (
    <form action={action} className="flex flex-col items-start gap-3">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        {pending ? tc("cancelling") : tc("cancel")}
      </Button>
      <FormMessage error={state.error} />
    </form>
  );
}
