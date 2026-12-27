"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { buttonClasses } from "@/components/button";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { Select } from "@/components/select";
import { SubmitButton } from "@/components/submit-button";
import { SHIFT_COLORS, toInputTime, type ShiftTemplate } from "@/lib/schedule";
import { addTemplate, setTemplateArchived, updateTemplate } from "../actions";

// Name, times and colour: the same fields for adding and editing.
function TemplateFields({ template }: { template?: ShiftTemplate }) {
  const t = useTranslations("schedule");
  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_8rem_8rem_9rem]">
      <Field
        label={t("templates.name")}
        name="name"
        required
        maxLength={40}
        defaultValue={template?.name}
        placeholder={t("templates.namePlaceholder")}
      />
      <Field
        label={t("board.start")}
        name="start"
        type="time"
        required
        defaultValue={template?.start}
        className="type-condensed"
      />
      <Field
        label={t("board.end")}
        name="end"
        type="time"
        required
        defaultValue={template ? toInputTime(template.end) : undefined}
        className="type-condensed"
      />
      <Select
        label={t("templates.colour")}
        name="color"
        defaultValue={template?.color ?? "other"}
      >
        {SHIFT_COLORS.map((c) => (
          <option key={c} value={c}>
            {t(`colors.${c}`)}
          </option>
        ))}
      </Select>
    </div>
  );
}

type State = FormState & { sent?: number };

export function AddTemplateForm() {
  const t = useTranslations("schedule.templates");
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
      <p className="-mt-2 text-xs text-muted">{t("endHint")}</p>
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText={t("adding")}>{t("add")}</SubmitButton>
    </form>
  );
}

export function EditTemplateForm({ template }: { template: ShiftTemplate }) {
  const t = useTranslations("schedule.templates");
  const tc = useTranslations("common");
  const [state, action, pending] = useActionState<FormState, FormData>(
    updateTemplate,
    {},
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={template.id} />
      <TemplateFields template={template} />
      <p className="-mt-2 text-xs text-muted">{t("keepTimes")}</p>
      <FormMessage error={state.error} message={state.message} />
      <div>
        <button type="submit" disabled={pending} className={buttonClasses()}>
          {pending ? tc("saving") : tc("save")}
        </button>
      </div>
    </form>
  );
}

export function ArchiveButton({ template }: { template: ShiftTemplate }) {
  const t = useTranslations("schedule.templates");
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
        aria-label={t(archiving ? "archiveLabel" : "bringBackLabel", {
          name: template.name,
        })}
        className={buttonClasses({ variant: "ghost", size: "sm" })}
      >
        {pending ? "…" : archiving ? t("archive") : t("bringBack")}
      </button>
    </form>
  );
}
