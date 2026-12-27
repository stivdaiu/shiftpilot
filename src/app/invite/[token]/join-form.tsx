"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { joinWithExistingAccount, joinWithNewAccount } from "./actions";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";

// Two ways to accept: create a new account, or log in to an existing one.
export function JoinForm({
  token,
  email,
  fullName,
}: {
  token: string;
  email: string;
  fullName: string;
}) {
  const t = useTranslations("invite");
  const ta = useTranslations("auth");
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [newState, newAction] = useActionState<FormState, FormData>(
    joinWithNewAccount,
    {},
  );
  const [oldState, oldAction] = useActionState<FormState, FormData>(
    joinWithExistingAccount,
    {},
  );

  const tab = (value: typeof mode, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      onClick={() => setMode(value)}
      className={cn(
        "flex-1 rounded-md px-3 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-amber",
        mode === value
          ? "bg-surface text-ink shadow-sm"
          : "text-muted hover:text-ink",
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="mt-8">
      <div
        role="tablist"
        aria-label={t("tabs.label")}
        className="flex gap-1 rounded-lg bg-canvas p-1"
      >
        {tab("new", t("tabs.new"))}
        {tab("existing", t("tabs.existing"))}
      </div>

      {mode === "new" ? (
        <form action={newAction} className="mt-6 flex flex-col gap-5">
          <input type="hidden" name="token" value={token} />
          <Field
            label={ta("email")}
            value={email}
            readOnly
            hint={t("emailHint")}
          />
          <Field
            label={ta("fullName")}
            name="fullName"
            defaultValue={fullName}
            autoComplete="name"
            required
          />
          <Field
            label={t("choosePassword")}
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            hint={ta("min8Hint")}
            required
          />
          <FormMessage error={newState.error} message={newState.message} />
          <SubmitButton pendingText={t("joining")}>
            {t("joinTeam")}
          </SubmitButton>
        </form>
      ) : (
        <form action={oldAction} className="mt-6 flex flex-col gap-5">
          <input type="hidden" name="token" value={token} />
          <Field label={ta("email")} value={email} readOnly />
          <Field
            label={ta("password")}
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
          <FormMessage error={oldState.error} />
          <SubmitButton pendingText={t("joining")}>
            {t("logInAndJoin")}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
