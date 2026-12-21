"use client";

import { startTransition, useActionState, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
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

  function openSwap(s: DayShift) {
    setShift(s);
    setOptions(null);
    loadSwapOptions().then(setOptions, () =>
      setOptions({ error: "Couldn't load your team. Please try again." }),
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
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Swap or give away this shift${several ? `: ${shift.start}–${shift.end}` : ""}`}
      className="inline-flex h-7 items-center gap-1 self-start rounded-md px-1.5 text-xs font-semibold text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber"
    >
      <ArrowLeftRight className="size-3" aria-hidden="true" />
      Swap{several && ` ${shift.start}`}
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
  return (
    <Modal
      title="Swap or give away"
      subtitle={shiftLabel(shift)}
      onClose={onClose}
    >
      {options === null ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : options.error ? (
        <FormMessage error={options.error} />
      ) : !options.colleagues?.length ? (
        <p className="text-sm text-muted">
          There’s no one else in your team to ask yet.
        </p>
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

const KINDS = [
  {
    value: "give_away",
    title: "Give away",
    text: "Someone else takes this shift.",
  },
  {
    value: "swap",
    title: "Swap",
    text: "You take one of their shifts instead.",
  },
] as const;

function SwapForm({
  shift,
  colleagues,
  onClose,
}: {
  shift: DayShift;
  colleagues: SwapColleague[];
  onClose: () => void;
}) {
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
        <legend className="sr-only">What do you want to do?</legend>
        {KINDS.map((k) => (
          <label
            key={k.value}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 focus-within:ring-2 focus-within:ring-amber/50",
              kind === k.value ? "border-ink" : "border-line hover:bg-canvas",
            )}
          >
            <input
              type="radio"
              name="kind"
              value={k.value}
              checked={kind === k.value}
              onChange={() => setKind(k.value)}
              className="mt-1 accent-amber"
            />
            <span>
              <span className="block text-sm font-semibold text-ink">
                {k.title}
              </span>
              <span className="block text-sm text-muted">{k.text}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <Select
        label={kind === "swap" ? "Swap with" : "Who can take it?"}
        name="colleague"
        required={kind === "swap"}
        value={colleagueId}
        onChange={(e) => {
          setColleagueId(e.target.value);
          setTheirShift("");
        }}
      >
        <option value="">
          {kind === "swap" ? "Choose a colleague" : "Anyone in my team"}
        </option>
        {colleagues.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>

      {kind === "swap" && colleague && (
        <Select
          label="For which of their shifts?"
          name="theirShift"
          required
          disabled={nothingToSwap}
          value={theirShift}
          onChange={(e) => setTheirShift(e.target.value)}
        >
          <option value="">
            {nothingToSwap ? "No shifts in the next 4 weeks" : "Choose a shift"}
          </option>
          {colleague.shifts.map((s) => (
            <option key={`${s.day}|${s.start}`} value={`${s.day}|${s.start}`}>
              {shiftLabel(s)}
            </option>
          ))}
        </Select>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">
          Note <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea
          name="note"
          maxLength={300}
          rows={2}
          placeholder="e.g. I have an exam that morning"
          className="rounded-md border border-line bg-surface px-3 py-2 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
      </label>

      <p className="text-sm text-muted">
        Your colleague accepts, then a manager approves. Your schedule changes
        only after approval.
      </p>

      <FormMessage error={state.error} />

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || nothingToSwap}
          className={buttonClasses()}
        >
          {pending ? "Sending…" : "Send request"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses({ variant: "ghost" })}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
