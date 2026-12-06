"use client";

import { useActionState } from "react";
import { createCompany } from "./actions";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";

export function CompanyForm({ defaultName }: { defaultName: string }) {
  const [state, formAction] = useActionState<FormState, FormData>(
    createCompany,
    {},
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field
        label="Company name"
        name="companyName"
        placeholder="e.g. Café Tirana"
        required
      />
      <Field
        label="Your full name"
        name="ownerName"
        defaultValue={defaultName}
        required
      />
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <SubmitButton pendingText="Creating company…">
        Create company
      </SubmitButton>
    </form>
  );
}
