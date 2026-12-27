"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import type { EmailPrefs } from "@/lib/email/prefs";
import { cn } from "@/lib/utils";
import { saveEmailPrefs } from "@/app/(app)/settings/email-actions";

const KINDS = ["timeOff", "approvals", "swaps", "schedule"] as const;

export function EmailPrefsForm({
  initial,
  canApprove,
}: {
  initial: EmailPrefs;
  canApprove: boolean; // employees never get requests to decide
}) {
  const t = useTranslations("settings.account.email");
  const tc = useTranslations("common");
  const [prefs, setPrefs] = useState(initial);
  const [state, action, pending] = useActionState<FormState, FormData>(
    saveEmailPrefs,
    {},
  );
  const set = (key: keyof EmailPrefs, on: boolean) =>
    setPrefs({ ...prefs, [key]: on });

  return (
    <form
      // Sends every setting, also the ones that are switched off or not shown.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData();
        for (const [key, on] of Object.entries(prefs))
          formData.set(key, String(on));
        startTransition(() => action(formData));
      }}
      className="flex flex-col items-start gap-5"
    >
      <label className="flex cursor-pointer items-center gap-3">
        <span className="relative shrink-0">
          <input
            type="checkbox"
            role="switch"
            checked={prefs.enabled}
            onChange={(e) => set("enabled", e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={cn(
              "block h-7 w-12 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-amber peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface",
              prefs.enabled ? "bg-amber" : "bg-muted/40",
            )}
          />
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-1 size-5 rounded-full bg-white shadow transition-all",
              prefs.enabled ? "left-6" : "left-1",
            )}
          />
        </span>
        <span className="font-semibold text-ink">{t("enabled")}</span>
      </label>

      <fieldset
        disabled={!prefs.enabled}
        className="flex flex-col gap-3 disabled:opacity-50"
      >
        <legend className="sr-only">{t("which")}</legend>
        {KINDS.filter((k) => k !== "approvals" || canApprove).map((k) => (
          <label key={k} className="flex items-center gap-3 text-ink">
            <input
              type="checkbox"
              checked={prefs[k]}
              onChange={(e) => set(k, e.target.checked)}
              className="size-4 shrink-0 accent-ink"
            />
            {t(`kinds.${k}`)}
          </label>
        ))}
      </fieldset>

      <FormMessage error={state.error} message={state.message} />
      <Button type="submit" disabled={pending}>
        {pending ? tc("saving") : tc("save")}
      </Button>
    </form>
  );
}
