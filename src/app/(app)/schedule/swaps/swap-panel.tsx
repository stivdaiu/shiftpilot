"use client";

import { startTransition, useActionState, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { FormState } from "@/app/(auth)/actions";
import { buttonClasses } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { Modal } from "@/components/modal";
import { Select } from "@/components/select";
import { cn } from "@/lib/utils";
import { shiftLabel, type DayShift } from "@/lib/swaps";
import {
  loadSwapOptions,
  requestSwap,
  type SwapColleague,
  type SwapOptions,
} from "./actions";

// Opens the swap panel for one of my shifts. Put `panel` anywhere on the page.
export function useSwapPanel() {
  const [shift, setShift] = useState<DayShift | null>(null);
  const [options, setOptions] = useState<SwapOptions | null>(null); // null while loading
  const t = useTranslations("swaps.panel");

  function openSwap(s: DayShift) {
    setShift(s);
    setOptions(null);
    loadSwapOptions().then(setOptions, () =>
      setOptions({ error: t("loadFailed") }),
    );
  }

  const panel = shift && (
    <SwapPanel shift={shift} options={options} onClose={() => setShift(null)} />
  );
  return { openSwap, panel };
}

// The small "Swap" button on a shift. `several`: there's more than one shift that day,
// so the button says which one.
export function SwapTrigger({
  shift,
  several = false,
  onClick,
}: {
  shift: DayShift;
  several?: boolean;
  onClick: () => void;
}) {
  const t = useTranslations("swaps.panel");
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        several
          ? t("triggerLabelTimes", { start: shift.start, end: shift.end })
          : t("triggerLabel")
      }
      className="inline-flex h-7 items-center gap-1 self-start rounded-md px-1.5 text-xs font-semibold text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber"
    >
      <ArrowLeftRight className="size-3" aria-hidden="true" />
      {t("trigger")}
      {several && ` ${shift.start}`}
    </button>
  );
}

// The button with its own panel, for the "My shifts" lists.
export function SwapButton({
  shift,
  several,
}: {
  shift: DayShift;
  several?: boolean;
}) {
  const { openSwap, panel } = useSwapPanel();
  return (
    <>
      <SwapTrigger
        shift={shift}
        several={several}
        onClick={() => openSwap(shift)}
      />
      {panel}
    </>
  );
}

function SwapPanel({
  shift,
  options,
  onClose,
}: {
  shift: DayShift;
  options: SwapOptions | null;
  onClose: () => void;
}) {
  const t = useTranslations("swaps.panel");
  const locale = useLocale();
  return (
    <Modal
      title={t("title")}
      subtitle={shiftLabel(shift, locale)}
      onClose={onClose}
    >
      {options === null ? (
        <p className="text-sm text-muted">{t("loading")}</p>
      ) : options.error ? (
        <FormMessage error={options.error} />
      ) : !options.colleagues?.length ? (
        <p className="text-sm text-muted">{t("nobody")}</p>
      ) : (
        <SwapForm
          shift={shift}
          colleagues={options.colleagues}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

// The texts are in the messages: swaps.panel.kinds.<value>.
const KINDS = ["give_away", "swap"] as const;

function SwapForm({
  shift,
  colleagues,
  onClose,
}: {
  shift: DayShift;
  colleagues: SwapColleague[];
  onClose: () => void;
}) {
  const t = useTranslations("swaps.panel");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [kind, setKind] = useState<"give_away" | "swap">("give_away");
  const [colleagueId, setColleagueId] = useState("");
  const [theirShift, setTheirShift] = useState("");
  const [state, action, pending] = useActionState<FormState, FormData>(
    async (prev, formData) => {
      const result = await requestSwap(prev, formData);
      if (!result.error) onClose();
      return result;
    },
    {},
  );
  const colleague = colleagues.find((c) => c.id === colleagueId);
  const nothingToSwap = kind === "swap" && colleague?.shifts.length === 0;

  return (
    <form
      // Sent by hand: with action={…} React clears the choices after an error.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="day" value={shift.day} />
      <input type="hidden" name="start" value={shift.start} />

      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">{t("what")}</legend>
        {KINDS.map((k) => (
          <label
            key={k}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 focus-within:ring-2 focus-within:ring-amber/50",
              kind === k ? "border-ink" : "border-line hover:bg-canvas",
            )}
          >
            <input
              type="radio"
              name="kind"
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
              className="mt-1 accent-amber"
            />
            <span>
              <span className="block text-sm font-semibold text-ink">
                {t(`kinds.${k}.title`)}
              </span>
              <span className="block text-sm text-muted">
                {t(`kinds.${k}.text`)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      <Select
        label={kind === "swap" ? t("swapWith") : t("whoCanTake")}
        name="colleague"
        required={kind === "swap"}
        value={colleagueId}
        onChange={(e) => {
          setColleagueId(e.target.value);
          setTheirShift("");
        }}
      >
        <option value="">
          {kind === "swap" ? t("chooseColleague") : t("anyone")}
        </option>
        {colleagues.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>

      {kind === "swap" && colleague && (
        <Select
          label={t("whichShift")}
          name="theirShift"
          required
          disabled={nothingToSwap}
          value={theirShift}
          onChange={(e) => setTheirShift(e.target.value)}
        >
          <option value="">
            {nothingToSwap ? t("noShifts") : t("chooseShift")}
          </option>
          {colleague.shifts.map((s) => (
            <option key={`${s.day}|${s.start}`} value={`${s.day}|${s.start}`}>
              {shiftLabel(s, locale)}
            </option>
          ))}
        </Select>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">
          {t("note")}{" "}
          <span className="font-normal text-muted">{tc("optional")}</span>
        </span>
        <textarea
          name="note"
          maxLength={300}
          rows={2}
          placeholder={t("notePlaceholder")}
          className="rounded-md border border-line bg-surface px-3 py-2 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
      </label>

      <p className="text-sm text-muted">{t("how")}</p>

      <FormMessage error={state.error} />

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || nothingToSwap}
          className={buttonClasses()}
        >
          {pending ? tc("sending") : t("send")}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses({ variant: "ghost" })}
        >
          {tc("cancel")}
        </button>
      </div>
    </form>
  );
}
