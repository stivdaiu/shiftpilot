"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, type FormState } from "../actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

export default function LoginPage() {
  const [state, formAction] = useActionState<FormState, FormData>(login, {});

  return (
    <>
      <h1 className="type-display text-3xl">Welcome back</h1>
      <p className="mt-2 text-muted">Log in to see your team&apos;s week.</p>

      <form action={formAction} className="mt-8 flex flex-col gap-5">
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <FormMessage error={state.error} />
        <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
      </form>

      <p className="mt-8 text-sm text-muted">
        New to ShiftPilot?{" "}
        <Link
          href="/signup"
          className="font-semibold text-ink underline underline-offset-4"
        >
          Create an account
        </Link>
      </p>
    </>
  );
}
