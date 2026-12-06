"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup, type FormState } from "../actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

export default function SignupPage() {
  const [state, formAction] = useActionState<FormState, FormData>(signup, {});

  return (
    <>
      <h1 className="type-display text-3xl">Set up your team</h1>
      <p className="mt-2 text-muted">
        Create your account first. Adding your company takes one more minute.
      </p>

      <form action={formAction} className="mt-8 flex flex-col gap-5">
        <Field label="Full name" name="fullName" autoComplete="name" required />
        <Field
          label="Work email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          hint="At least 8 characters."
          required
        />
        <FormMessage error={state.error} message={state.message} />
        <SubmitButton pendingText="Creating account…">
          Create account
        </SubmitButton>
      </form>

      <p className="mt-8 text-sm text-muted">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-ink underline underline-offset-4"
        >
          Log in
        </Link>
      </p>
    </>
  );
}
