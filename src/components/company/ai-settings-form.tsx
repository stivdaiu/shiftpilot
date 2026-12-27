"use client";

import { useActionState, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CircleAlert, Gavel, ShieldCheck, Sparkles, Users } from "lucide-react";
import type { FormState } from "@/app/(auth)/actions";
import type { AiSettings, AiStats } from "@/lib/ai-settings";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";

type Props = {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial: AiSettings;
  stats: AiStats;
  ready: boolean; // the server has the keys it needs
};

const GUIDELINE_EXAMPLES = ["december", "kitchen", "ahead"] as const;

// How much ShiftPilot AI may decide on its own. One form, three parts:
// the switch (with how it works), the limits, and the guidelines.
export function AiSettingsForm({ action, initial, stats, ready }: Props) {
  const t = useTranslations("settings.ai");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [state, formAction] = useActionState(action, {});
  const [enabled, setEnabled] = useState(initial.enabled);
  const [maxDays, setMaxDays] = useState(String(initial.maxDays));
  const [notice, setNotice] = useState(String(initial.minNoticeDays));
  const [pct, setPct] = useState(String(initial.maxTeamOffPct));
  const [types, setTypes] = useState(
    () =>
      new Set(
        initial.leaveTypes.filter((lt) => lt.aiDecides).map((lt) => lt.id),
      ),
  );
  const guidelinesRef = useRef<HTMLTextAreaElement>(null);

  const typeNames = initial.leaveTypes
    .filter((lt) => types.has(lt.id))
    .map((lt) => lt.name.toLowerCase());
  const total =
    stats.approved + stats.rejected + stats.escalated + stats.changed;

  function addExample(text: string) {
    const el = guidelinesRef.current;
    if (!el || el.value.includes(text)) return;
    el.value = el.value.trim() ? `${el.value.trim()}\n${text}` : text;
    el.focus();
  }

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {/* 1. The switch, and how it works */}
      <section className="overflow-hidden rounded-2xl bg-panel text-white ring-1 ring-amber/30">
        <div className="flex items-start justify-between gap-4 p-5 sm:p-7">
          <div className="flex items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber text-on-amber">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-bold">{t("heading")}</h2>
              <p className="mt-1 text-sm text-white/70">
                {enabled ? t("on") : t("off")}
              </p>
            </div>
          </div>
          <label className="relative mt-1 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              name="enabled"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="peer sr-only"
            />
            <span className="sr-only">{t("switchLabel")}</span>
            <span
              aria-hidden="true"
              className={cn(
                "block h-7 w-12 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-amber peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-panel",
                enabled ? "bg-amber" : "bg-white/20",
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "absolute top-1 size-5 rounded-full bg-white shadow transition-all",
                enabled ? "left-6" : "left-1",
              )}
            />
          </label>
        </div>

        <ol className="grid border-t border-white/10 sm:grid-cols-3">
          {(
            [
              { icon: ShieldCheck, key: "rules" },
              { icon: Gavel, key: "decides" },
              { icon: Users, key: "people" },
            ] as const
          )
            .map((step) => ({
              icon: step.icon,
              title: t(`steps.${step.key}.title`),
              text: t(`steps.${step.key}.text`),
            }))
            .map((s, i) => (
              <li
                key={s.title}
                className={cn(
                  "flex gap-3 p-5 sm:flex-col sm:p-6",
                  i > 0 && "border-t border-white/10 sm:border-l sm:border-t-0",
                )}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-amber">
                  {i + 1}
                </span>
                <div>
                  <p className="flex items-center gap-1.5 font-semibold">
                    <s.icon className="size-4 text-amber" aria-hidden="true" />
                    {s.title}
                  </p>
                  <p className="mt-1 text-sm text-white/65">{s.text}</p>
                </div>
              </li>
            ))}
        </ol>

        {!ready && (
          <p className="flex items-start gap-2 border-t border-white/10 bg-amber/15 px-5 py-3 text-sm text-white sm:px-7">
            <CircleAlert
              className="mt-0.5 size-4 shrink-0 text-amber"
              aria-hidden="true"
            />
            {t("notReady")}
          </p>
        )}
      </section>

      {/* What the AI did lately */}
      <section
        aria-labelledby="ai-stats"
        className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="ai-stats" className="font-semibold text-ink">
          {t("stats.heading")}
        </h2>
        {total === 0 ? (
          <p className="mt-2 text-sm text-muted">{t("stats.none")}</p>
        ) : (
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat
              label={t("stats.approved")}
              value={stats.approved}
              tone="text-leaf"
            />
            <Stat
              label={t("stats.rejected")}
              value={stats.rejected}
              tone="text-ink"
            />
            <Stat
              label={t("stats.escalated")}
              value={stats.escalated}
              tone="text-ink"
            />
            <Stat
              label={t("stats.changed")}
              value={stats.changed}
              tone="text-ink"
            />
          </dl>
        )}
      </section>

      {/* 2. Limits */}
      {/* When the AI is off these are greyed out and can't be clicked (inert), but their values are still saved. */}
      <fieldset
        inert={!enabled}
        className={cn(
          "rounded-2xl border border-line bg-surface p-5 transition-opacity sm:p-6",
          !enabled && "opacity-55",
        )}
      >
        <legend className="sr-only">{t("limits.heading")}</legend>
        <h2 className="font-semibold text-ink">{t("limits.heading")}</h2>
        <p className="mt-1 text-sm text-muted">{t("limits.intro")}</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <LimitTile
            name="maxDays"
            label={t("limits.maxDays")}
            unit={t("limits.maxDaysUnit", { count: Number(maxDays) || 0 })}
            min={1}
            max={30}
            value={maxDays}
            onChange={setMaxDays}
          />
          <LimitTile
            name="minNoticeDays"
            label={t("limits.notice")}
            unit={t("limits.noticeUnit", { count: Number(notice) || 0 })}
            min={0}
            max={90}
            value={notice}
            onChange={setNotice}
          />
          <LimitTile
            name="maxTeamOffPct"
            label={t("limits.pct")}
            unit={t("limits.pctUnit")}
            min={1}
            max={100}
            value={pct}
            onChange={setPct}
          />
        </div>

        <h3 className="mt-6 text-sm font-semibold text-ink">
          {t("limits.types")}
        </h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {initial.leaveTypes.map((lt) => (
            <label key={lt.id} className="cursor-pointer">
              <input
                type="checkbox"
                name="aiTypes"
                value={lt.id}
                checked={types.has(lt.id)}
                onChange={(e) => {
                  const next = new Set(types);
                  if (e.target.checked) next.add(lt.id);
                  else next.delete(lt.id);
                  setTypes(next);
                }}
                className="peer sr-only"
              />
              <span className="block rounded-full border border-line px-3.5 py-1.5 text-sm text-muted transition peer-checked:border-ink peer-checked:bg-ink peer-checked:text-canvas peer-focus-visible:ring-2 peer-focus-visible:ring-amber/50">
                {lt.name}
              </span>
            </label>
          ))}
        </div>

        <p
          className="mt-6 rounded-xl bg-canvas px-4 py-3 text-sm text-text"
          aria-live="polite"
        >
          {typeNames.length === 0
            ? t("limits.noTypes")
            : t.rich("limits.summary", {
                types: new Intl.ListFormat(locale, {
                  type: "conjunction",
                }).format(typeNames),
                days: Number(maxDays) || 0,
                notice: Number(notice) || 0,
                pct: pct || "?",
                b: (chunks) => <strong className="text-ink">{chunks}</strong>,
              })}
        </p>
      </fieldset>

      {/* 3. Guidelines */}
      {/* When the AI is off these are greyed out and can't be clicked (inert), but their values are still saved. */}
      <fieldset
        inert={!enabled}
        className={cn(
          "rounded-2xl border border-line bg-surface p-5 transition-opacity sm:p-6",
          !enabled && "opacity-55",
        )}
      >
        <legend className="sr-only">{t("guidelines.label")}</legend>
        <label htmlFor="guidelines" className="font-semibold text-ink">
          {t("guidelines.label")}{" "}
          <span className="font-normal text-muted">{tc("optional")}</span>
        </label>
        <p className="mt-1 text-sm text-muted">{t("guidelines.intro")}</p>
        <textarea
          ref={guidelinesRef}
          id="guidelines"
          name="guidelines"
          rows={5}
          maxLength={2000}
          defaultValue={initial.guidelines}
          placeholder={t("guidelines.placeholder")}
          className="mt-4 w-full rounded-xl border border-line bg-canvas px-4 py-3 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">
            {t("guidelines.addExample")}
          </span>
          {GUIDELINE_EXAMPLES.map((key) => t(`guidelines.examples.${key}`)).map(
            (g) => (
              <button
                key={g}
                type="button"
                onClick={() => addExample(g)}
                className="rounded-full border border-dashed border-line px-3 py-1 text-left text-xs text-text hover:border-ink hover:text-ink"
              >
                + {g}
              </button>
            ),
          )}
        </div>
      </fieldset>

      <div className="flex flex-col gap-3">
        <FormMessage error={state.error} message={state.message} />
        <SubmitButton pendingText={tc("saving")}>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div>
      <dd
        className={cn(
          "text-3xl font-extrabold leading-none tracking-tight [font-stretch:118%]",
          tone,
        )}
      >
        {value}
      </dd>
      <dt className="mt-1 text-sm text-muted">{label}</dt>
    </div>
  );
}

type LimitProps = {
  name: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  value: string;
  onChange: (v: string) => void;
};

// A limit as a tile: big number you can type in, with its unit next to it.
function LimitTile({
  name,
  label,
  unit,
  min,
  max,
  value,
  onChange,
}: LimitProps) {
  return (
    <label className="flex flex-col rounded-xl border border-line bg-canvas p-4 focus-within:border-ink">
      <span className="text-sm font-semibold text-ink">{label}</span>
      <span className="mt-2 flex items-baseline gap-2">
        <input
          type="number"
          name={name}
          min={min}
          max={max}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: `${Math.max(value.length, 1) + 0.6}ch` }}
          className="bg-transparent text-4xl font-extrabold leading-none tracking-tight text-ink [appearance:textfield] [font-stretch:118%] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="text-sm text-muted">{unit}</span>
      </span>
    </label>
  );
}
