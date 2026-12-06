"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup, type FormState } from "../actions";
import { Field } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";

export default function SignupPage() {
  const [state, formAction] = useActionState<FormState, FormData>(signup, {});

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Create your account</h1>
        <p className="text-sm text-gray-600">
          Start managing your team&apos;s shifts and holidays.
        </p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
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
          required
        />

        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state.message && (
          <p className="text-sm text-green-700">{state.message}</p>
        )}

        <SubmitButton pendingText="Creating account…">Sign up</SubmitButton>
      </form>

      <p className="text-center text-sm text-gray-600">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-black underline">
          Log in
        </Link>
      </p>
    </main>
  );
}
