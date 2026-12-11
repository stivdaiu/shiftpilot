"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/(auth)/actions";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { markDaysOff } from "./actions";

type State = FormState & { sent?: number };

const INPUT =
  "h-11 w-full rounded-md border border-line bg-surface px-3 text-ink focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50";

// The owner's days off: no approval and no balance. The database checks the dates.
export function OwnerDaysOffForm({ today }: { today: string }) {
  const [state, action] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await markDaysOff(prev, formData);
      return { ...result, sent: (prev.sent ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <div key={state.sent ?? 0} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">First day</span>
            <input
              type="date"
              name="startDate"
              required
              min={today}
              className={INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">Last day</span>
            <input type="date" name="endDate" min={today} className={INPUT} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-ink">
            Note{" "}
            <span className="font-normal text-muted">
              (optional, only you see it)
            </span>
          </span>
          <input
            name="note"
            maxLength={500}
            placeholder="e.g. Trip to Vienna"
            className={INPUT}
          />
        </label>
      </div>
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText="Saving…">Mark as off</SubmitButton>
    </form>
  );
}
