"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import type { LeaveType } from "@/lib/leave";
import { Field } from "@/components/field";
import { Select } from "@/components/select";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";
import { previewLeave, requestLeave, type Preview } from "./actions";

type State = FormState & { sent?: number };

export function RequestForm({
  types,
  today,
}: {
  types: LeaveType[];
  today: string;
}) {
  const t = useTranslations("timeOff.form");
  const tc = useTranslations("common");
  // `sent` counts successful requests. When it changes, the fields start fresh and empty.
  const [state, action] = useActionState<State, FormData>(
    async (prev, formData) => {
      const result = await requestLeave(prev, formData);
      return {
        ...result,
        sent: (prev.sent ?? 0) + (result.message || result.notice ? 1 : 0),
      };
    },
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-5">
      <RequestFields key={state.sent ?? 0} types={types} today={today} />
      <FormMessage
        error={state.error}
        message={state.message}
        notice={state.notice}
      />
      <SubmitButton pendingText={tc("sending")}>{t("send")}</SubmitButton>
    </form>
  );
}

function RequestFields({
  types,
  today,
}: {
  types: LeaveType[];
  today: string;
}) {
  const t = useTranslations("timeOff.form");
  const tc = useTranslations("common");
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [checking, startChecking] = useTransition();

  const usesBalance =
    types.find((type) => type.id === typeId)?.usesBalance ?? false;

  // Ask the database how many working days the dates use (it knows holidays and working days).
  useEffect(() => {
    if (!start || !end) return;
    const timer = setTimeout(() => {
      startChecking(async () =>
        setPreview(await previewLeave(start, end, usesBalance)),
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [start, end, usesBalance]);

  function onStartChange(value: string) {
    setStart(value);
    if (!end || end < value) setEnd(value); // a one-day request by default
  }

  const hasDates = Boolean(start && end);
  const overBalance = preview?.remaining !== undefined && preview.remaining < 0;
  const bad = overBalance || Boolean(preview?.error) || preview?.days === 0;

  return (
    <>
      <Select
        label={t("type")}
        name="leaveTypeId"
        value={typeId}
        onChange={(e) => setTypeId(e.target.value)}
      >
        {types.map((type) => (
          <option key={type.id} value={type.id}>
            {type.name}
          </option>
        ))}
      </Select>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t("firstDay")}
          name="startDate"
          type="date"
          required
          min={usesBalance ? today : undefined}
          value={start}
          onChange={(e) => onStartChange(e.target.value)}
        />
        <Field
          label={t("lastDay")}
          name="endDate"
          type="date"
          required
          min={start || (usesBalance ? today : undefined)}
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </div>

      <div
        aria-live="polite"
        className={cn(
          "rounded-lg border px-4 py-3 text-sm transition-opacity",
          !hasDates
            ? "border-line bg-canvas"
            : bad
              ? "border-danger/30 bg-danger/5"
              : "border-leaf/30 bg-leaf/5",
          checking && "opacity-60",
        )}
      >
        {!hasDates ? (
          <span className="text-muted">{t("pickDates")}</span>
        ) : preview?.error ? (
          <span className="text-danger">{preview.error}</span>
        ) : preview?.days === undefined ? (
          <span className="text-muted">{t("counting")}</span>
        ) : preview.days === 0 ? (
          <span className="text-danger">{t("allOff")}</span>
        ) : (
          <span className="text-ink">
            <strong className="type-condensed text-base">
              {t("workingDays", { count: preview.days })}
            </strong>
            {preview.remaining === undefined ? (
              <span className="text-muted">{t("noBalance")}</span>
            ) : overBalance ? (
              <span className="text-danger">
                {t("over", { count: -preview.remaining })}
              </span>
            ) : (
              <span className="text-muted">
                {t("leftAfter", {
                  count: preview.remaining,
                  year: preview.year ?? "",
                })}
              </span>
            )}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">
          {t("note")}{" "}
          <span className="font-normal text-muted">{tc("optional")}</span>
        </span>
        <textarea
          name="note"
          rows={2}
          maxLength={500}
          placeholder={t("notePlaceholder")}
          className="rounded-md border border-line bg-surface px-3 py-2 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
      </label>
    </>
  );
}
