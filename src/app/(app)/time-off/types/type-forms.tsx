"use client";

import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import type { LeaveTypeDetails } from "@/lib/leave";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";
import {
  addLeaveType,
  moveLeaveType,
  setLeaveTypeVisible,
  updateLeaveType,
} from "./actions";

// The two choices for each type, as checkboxes with a short explanation.
function TypeOptions({
  usesBalance,
  aiDecides,
  aiOn,
}: {
  usesBalance: boolean;
  aiDecides: boolean;
  aiOn: boolean;
}) {
  const t = useTranslations("timeOff.types");
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="sr-only">{t("options")}</legend>
      <Option
        name="usesBalance"
        defaultChecked={usesBalance}
        label={t("usesBalance")}
        hint={t("usesBalanceHint")}
      />
      <Option
        name="aiDecides"
        defaultChecked={aiDecides}
        label={t("aiMay")}
        hint={aiOn ? t("aiMayHint") : t("aiMayOffHint")}
      />
    </fieldset>
  );
}

function Option({
  name,
  label,
  hint,
  defaultChecked,
}: {
  name: string;
  label: string;
  hint: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-lg border border-line bg-canvas p-3 has-[:checked]:border-ink has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-amber/50">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-0.5 size-4 shrink-0 accent-ink"
      />
      <span>
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="mt-0.5 block text-sm text-muted">{hint}</span>
      </span>
    </label>
  );
}

type State = FormState & { sent?: number };

export function AddLeaveTypeForm({ aiOn }: { aiOn: boolean }) {
  const t = useTranslations("timeOff.types");
  // `sent` changes after each saved type, which empties the form.
  const [state, action] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await addLeaveType(prev, formData);
      return { ...result, sent: (prev.sent ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      <div key={state.sent ?? 0} className="flex flex-col gap-4">
        <Field
          label={t("name")}
          name="name"
          required
          maxLength={50}
          placeholder={t("namePlaceholder")}
        />
        <TypeOptions usesBalance={false} aiDecides={false} aiOn={aiOn} />
      </div>
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText={t("adding")}>{t("add")}</SubmitButton>
    </form>
  );
}

// One leave type in the list: what it does, and buttons to edit, move, hide or show it.
export function LeaveTypeRow({
  type,
  aiOn,
  first,
  last,
}: {
  type: LeaveTypeDetails;
  aiOn: boolean;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations("timeOff.types");
  const tc = useTranslations("common");
  const [editing, setEditing] = useState(false);
  const [moveState, move, moving] = useActionState<FormState, FormData>(
    moveLeaveType,
    {},
  );
  const [showState, show, showing] = useActionState<FormState, FormData>(
    setLeaveTypeVisible,
    {},
  );

  return (
    <li className={cn("px-5 py-4 sm:px-6", !type.isActive && "bg-canvas/60")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              "font-semibold",
              type.isActive ? "text-ink" : "text-muted",
            )}
          >
            {type.name}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {!type.isActive && <Badge>{t("hidden")}</Badge>}
            <Badge tone={type.usesBalance ? "leaf" : "neutral"}>
              {type.usesBalance ? t("usesBalance") : t("noBalance")}
            </Badge>
            {type.aiDecides && (
              <Badge tone="amber">{aiOn ? t("aiDecides") : t("aiOff")}</Badge>
            )}
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {type.requestsThisYear === 0
              ? t("notUsed")
              : t("usedThisYear", { count: type.requestsThisYear })}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <form action={move} className="flex">
            <input type="hidden" name="typeId" value={type.id} />
            <IconButton
              name="direction"
              value="up"
              label={t("moveUp", { name: type.name })}
              disabled={first || moving}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </IconButton>
            <IconButton
              name="direction"
              value="down"
              label={t("moveDown", { name: type.name })}
              disabled={last || moving}
            >
              <ArrowDown className="size-4" aria-hidden="true" />
            </IconButton>
          </form>
          <form action={show}>
            <input type="hidden" name="typeId" value={type.id} />
            <input
              type="hidden"
              name="visible"
              value={type.isActive ? "false" : "true"}
            />
            <IconButton
              label={
                type.isActive
                  ? t("hide", { name: type.name })
                  : t("show", { name: type.name })
              }
              disabled={showing}
            >
              {type.isActive ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </IconButton>
          </form>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setEditing((e) => !e)}
            aria-expanded={editing}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            {editing ? tc("close") : tc("edit")}
          </Button>
        </div>
      </div>

      {(moveState.error || showState.error) && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {moveState.error ?? showState.error}
        </p>
      )}

      {editing && (
        <EditForm type={type} aiOn={aiOn} onDone={() => setEditing(false)} />
      )}
    </li>
  );
}

function EditForm({
  type,
  aiOn,
  onDone,
}: {
  type: LeaveTypeDetails;
  aiOn: boolean;
  onDone: () => void;
}) {
  const t = useTranslations("timeOff.types");
  const tc = useTranslations("common");
  const [state, action] = useActionState<FormState, FormData>(
    async (prev, formData) => {
      const result = await updateLeaveType(prev, formData);
      if (result.message) onDone();
      return result;
    },
    {},
  );

  return (
    <form
      action={action}
      className="mt-4 flex flex-col gap-4 rounded-xl border border-line bg-canvas p-4"
    >
      <input type="hidden" name="typeId" value={type.id} />
      <Field
        label={t("name")}
        name="name"
        required
        maxLength={50}
        defaultValue={type.name}
      />
      <TypeOptions
        usesBalance={type.usesBalance}
        aiDecides={type.aiDecides}
        aiOn={aiOn}
      />
      {type.requestsThisYear > 0 && (
        <p className="rounded-md border border-amber/50 bg-amber/10 px-3 py-2 text-sm text-ink">
          {t("changeWarning", { count: type.requestsThisYear })}
        </p>
      )}
      <FormMessage error={state.error} />
      <div className="flex gap-2">
        <SubmitButton pendingText={tc("saving")}>{tc("save")}</SubmitButton>
        <Button type="button" variant="ghost" onClick={onDone}>
          {tc("cancel")}
        </Button>
      </div>
    </form>
  );
}

function IconButton({
  children,
  label,
  disabled,
  name,
  value,
}: {
  children: React.ReactNode;
  label: string;
  disabled?: boolean;
  name?: string;
  value?: string;
}) {
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-md p-2 text-muted hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
