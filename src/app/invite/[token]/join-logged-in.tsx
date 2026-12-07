"use client";

import { useActionState } from "react";
import { joinLoggedIn } from "./actions";
import type { FormState } from "@/app/(auth)/actions";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

export function JoinLoggedIn({
  token,
  companyName,
}: {
  token: string;
  companyName: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(
    joinLoggedIn,
    {},
  );
  return (
    <form action={formAction} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormMessage error={state.error} />
      <SubmitButton pendingText="Joining…">Join {companyName}</SubmitButton>
    </form>
  );
}
