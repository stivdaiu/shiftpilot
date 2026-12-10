"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import {
  changePassword,
  updateMyProfile,
} from "@/app/(app)/settings/account-actions";

export function ProfileForm({
  fullName,
  phone,
  email,
}: {
  fullName: string;
  phone: string | null;
  email: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    updateMyProfile,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Full name"
          name="fullName"
          defaultValue={fullName}
          required
          maxLength={100}
          autoComplete="name"
        />
        <Field
          label="Phone"
          name="phone"
          type="tel"
          defaultValue={phone ?? ""}
          maxLength={20}
          autoComplete="tel"
          placeholder="+355 69 123 4567"
        />
      </div>
      <Field
        label="Email"
        name="email"
        type="email"
        value={email}
        readOnly
        hint="To change your email, ask HR."
      />
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText="Saving…">Save</SubmitButton>
    </form>
  );
}

type State = FormState & { done?: number };

export function PasswordForm() {
  // `done` changes after a successful change, which empties the fields.
  const [state, action] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await changePassword(prev, formData);
      return { ...result, done: (prev.done ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-5">
      <div key={state.done ?? 0} className="grid gap-4 sm:grid-cols-3">
        <Field
          label="Current password"
          name="current"
          type="password"
          required
          autoComplete="current-password"
        />
        <Field
          label="New password"
          name="next"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          hint="At least 8 characters."
        />
        <Field
          label="Repeat new password"
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText="Changing…">Change password</SubmitButton>
    </form>
  );
}
