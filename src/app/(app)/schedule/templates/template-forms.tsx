"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/(auth)/actions";
import { buttonClasses } from "@/components/button";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Select } from "@/components/select";
import { SubmitButton } from "@/components/submit-button";
import {
  COLOR_LABELS,
  toInputTime,
  type ShiftColor,
  type ShiftTemplate,
} from "@/lib/schedule";
import { addTemplate, setTemplateArchived, updateTemplate } from "../actions";

const COLORS = Object.keys(COLOR_LABELS) as ShiftColor[];

// Name, times and colour: the same fields for adding and editing.
function TemplateFields({ template }: { template?: ShiftTemplate }) {
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_8rem_8rem_9rem]">
      <Field
        label="Name"
        name="name"
        required
        maxLength={40}
        defaultValue={template?.name}
        placeholder="e.g. Split, Opening"
      />
      <Field
        label="Start"
        name="start"
        type="time"
        required
        defaultValue={template?.start}
        className="type-condensed"
      />
      <Field
        label="End"
        name="end"
        type="time"
        required
        defaultValue={template ? toInputTime(template.end) : undefined}
        className="type-condensed"
      />
      <Select
        label="Colour"
        name="color"
        defaultValue={template?.color ?? "other"}
      >
        {COLORS.map((c) => (
          <option key={c} value={c}>
            {COLOR_LABELS[c]}
          </option>
        ))}
      </Select>
    </div>
  );
}

type State = FormState & { sent?: number };

export function AddTemplateForm() {
  // `sent` changes after each saved shift type, which gives the fields a fresh start.
  const [state, action] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await addTemplate(prev, formData);
      return { ...result, sent: (prev.sent ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <div key={state.sent ?? 0}>
        <TemplateFields />
      </div>
      <p className="-mt-2 text-xs text-muted">
        An end before the start means the shift ends the next day. Use 00:00 for
        midnight.
      </p>
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText="Adding…">Add shift type</SubmitButton>
    </form>
  );
}

export function EditTemplateForm({ template }: { template: ShiftTemplate }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    updateTemplate,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={template.id} />
      <TemplateFields template={template} />
      <p className="-mt-2 text-xs text-muted">
        Shifts already planned keep their times.
      </p>
      <FormMessage error={state.error} message={state.message} />
      <div>
        <button type="submit" disabled={pending} className={buttonClasses()}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

export function ArchiveButton({ template }: { template: ShiftTemplate }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    setTemplateArchived,
    {},
  );
  const archiving = !template.archived;
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={template.id} />
      <input type="hidden" name="archived" value={String(archiving)} />
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
      <button
        type="submit"
        disabled={pending}
        aria-label={`${archiving ? "Archive" : "Bring back"} ${template.name}`}
        className={buttonClasses({ variant: "ghost", size: "sm" })}
      >
        {pending ? "…" : archiving ? "Archive" : "Bring back"}
      </button>
    </form>
  );
}
