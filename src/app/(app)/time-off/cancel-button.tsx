"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { Button } from "@/components/button";
import { cancelLeave } from "./actions";

export function CancelButton({ requestId }: { requestId: string }) {
  const t = useTranslations("common");
  const [state, action, pending] = useActionState<FormState, FormData>(
    cancelLeave,
    {},
  );
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="requestId" value={requestId} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>
        {pending ? t("cancelling") : t("cancel")}
      </Button>
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}
