"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";

type Initial = {
  enabled: boolean;
  maxDays: number;
  minNoticeDays: number;
  maxTeamOffPct: number;
  guidelines: string;
  leaveTypes: { id: string; name: string; aiDecides: boolean }[];
};

type Props = {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: Initial;
  canEdit: boolean;
};

// HR decides how much ShiftPilot AI may decide on its own.
export function AiSettingsForm({ action, initial, canEdit }: Props) {
  const [state, formAction] = useActionState(action, {});
  const [enabled, setEnabled] = useState(initial.enabled);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <fieldset disabled={!canEdit} className="flex flex-col gap-6">
        <label className="flex cursor-pointer items-start justify-between gap-4">
          <span>
            <span className="block font-semibold text-ink">
              Let ShiftPilot AI decide requests
            </span>
            <span className="mt-1 block text-sm text-muted">
              Clear cases are approved or rejected right away. Anything unclear
              or sensitive goes to a manager.
            </span>
          </span>
          <input
            type="checkbox"
            name="enabled"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={cn(
              "relative mt-1 h-6 w-11 shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-amber/50",
              enabled ? "bg-leaf" : "bg-line",
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 size-5 rounded-full bg-white shadow transition-all",
                enabled ? "left-[1.375rem]" : "left-0.5",
              )}
            />
          </span>
        </label>

        <div
          className={cn(
            "flex flex-col gap-6 transition-opacity",
            !enabled && "opacity-50",
          )}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label="Most days AI decides"
              name="maxDays"
              type="number"
              min={1}
              max={30}
              defaultValue={initial.maxDays}
              hint="Longer requests go to a person."
            />
            <Field
              label="Days of notice needed"
              name="minNoticeDays"
              type="number"
              min={0}
              max={90}
              defaultValue={initial.minNoticeDays}
              hint="Less notice can't be approved by AI."
            />
            <Field
              label="Max % of a team off"
              name="maxTeamOffPct"
              type="number"
              min={1}
              max={100}
              defaultValue={initial.maxTeamOffPct}
              hint="On the same day, counting this person."
            />
          </div>

          <fieldset>
            <legend className="text-sm font-semibold text-ink">
              Leave types the AI may decide
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {initial.leaveTypes.map((t) => (
                <label key={t.id} className="cursor-pointer">
                  <input
                    type="checkbox"
                    name="aiTypes"
                    value={t.id}
                    defaultChecked={t.aiDecides}
                    className="peer sr-only"
                  />
                  <span className="block rounded-full border border-line px-3.5 py-1.5 text-sm text-muted peer-checked:border-ink peer-checked:bg-ink peer-checked:text-canvas peer-focus-visible:ring-2 peer-focus-visible:ring-amber/50">
                    {t.name}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">
              Guidelines for the AI{" "}
              <span className="font-normal text-muted">(optional)</span>
            </span>
            <textarea
              name="guidelines"
              rows={4}
              maxLength={2000}
              defaultValue={initial.guidelines}
              placeholder={
                "e.g. December weekends are our busiest time: avoid approving them.\nKitchen needs at least 2 people every day."
              }
              className="rounded-md border border-line bg-surface px-3 py-2 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
            />
            <span className="text-sm text-muted">
              Write them like you would explain them to a new manager.
            </span>
          </label>
        </div>
      </fieldset>

      {canEdit && (
        <>
          <FormMessage error={state.error} message={state.message} />
          <SubmitButton pendingText="Saving…">Save AI settings</SubmitButton>
        </>
      )}
    </form>
  );
}
