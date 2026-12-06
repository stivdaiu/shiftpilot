"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, type FormState } from "../actions";
import { Field } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";

export default function LoginPage() {
  const [state, formAction] = useActionState<FormState, FormData>(login, {});

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Log in to ShiftPilot</h1>
        <p className="text-sm text-gray-600">Welcome back.</p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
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

        {state.error && <p className="text-sm text-red-600">{state.error}</p>}

        <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
      </form>

      <p className="text-center text-sm text-gray-600">
        New to ShiftPilot?{" "}
        <Link href="/signup" className="font-medium text-black underline">
          Create an account
        </Link>
      </p>
    </main>
  );
}
