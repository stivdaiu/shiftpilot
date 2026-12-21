"use client";

import {
  startTransition,
  useActionState,
  useOptimistic,
  useState,
} from "react";
import { CalendarPlus, Check, Copy } from "lucide-react";
import type { FormState } from "@/app/(auth)/actions";
import { Button, buttonClasses } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import {
  makeCalendarLink,
  removeCalendarLink,
  setCalendarTeam,
} from "@/app/(app)/settings/calendar-actions";

// Before there is a link.
export function MakeCalendarLink() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    makeCalendarLink,
    {},
  );
  return (
    <form action={action} className="flex flex-col items-start gap-3">
      <Button type="submit" disabled={pending}>
        <CalendarPlus className="size-4" aria-hidden="true" />
        {pending ? "Making your link…" : "Make my calendar link"}
      </Button>
      <FormMessage error={state.error} />
    </form>
  );
}

// The link, with ways to add it to a calendar, replace it or remove it.
export function CalendarLink({
  url,
  webcalUrl,
  includeTeam,
  teamLabel,
  lastUsed,
}: {
  url: string;
  webcalUrl: string;
  includeTeam: boolean;
  teamLabel: string | null; // null = employees, who only get their own shifts
  lastUsed: string | null;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Your calendar link"
            className="type-condensed h-10 min-w-0 flex-1 rounded-md border border-line bg-canvas px-3 text-sm text-ink focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
          />
          <Button type="button" variant="secondary" onClick={copy}>
            {copied ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="text-xs text-muted">
          Keep this link private: anyone with it can see these shifts.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <a
          href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses()}
        >
          Add to Google Calendar
        </a>
        <a href={webcalUrl} className={buttonClasses({ variant: "secondary" })}>
          Add to Apple / Outlook
        </a>
      </div>

      {teamLabel && (
        <TeamCheckbox label={teamLabel} includeTeam={includeTeam} />
      )}

      {lastUsed && (
        <p className="text-sm text-muted">
          Last opened by a calendar app: {lastUsed}
        </p>
      )}

      <ReplaceOrRemove includeTeam={includeTeam} />
    </div>
  );
}

// Saves as soon as it's clicked.
function TeamCheckbox({
  label,
  includeTeam,
}: {
  label: string;
  includeTeam: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    setCalendarTeam,
    {},
  );
  // Shows the new choice while it's being saved, and goes back if saving fails.
  const [checked, setChecked] = useOptimistic(includeTeam);

  return (
    <div className="flex flex-col gap-3">
      <label className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-ink">
        <input
          type="checkbox"
          checked={checked}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            const formData = new FormData();
            formData.set("withTeam", String(next));
            startTransition(() => {
              setChecked(next);
              action(formData);
            });
          }}
          className="mt-0.5 size-4 shrink-0 accent-ink"
        />
        {label}
      </label>
      <FormMessage error={state.error} message={state.message} />
    </div>
  );
}

function ReplaceOrRemove({ includeTeam }: { includeTeam: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [made, make, making] = useActionState<FormState, FormData>(
    async (prev, formData) => {
      const result = await makeCalendarLink(prev, formData);
      if (!result.error) setConfirming(false);
      return result;
    },
    {},
  );
  const [removed, remove, removing] = useActionState<FormState>(
    removeCalendarLink,
    {},
  );
  const busy = making || removing;

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-5">
      {confirming ? (
        <form
          action={make}
          className="flex flex-col gap-3 rounded-md border border-amber/50 bg-amber/10 p-4"
        >
          <input type="hidden" name="withTeam" value={String(includeTeam)} />
          <p className="text-sm text-ink">
            Your old link stops working. Add the new one to your calendar again.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              {making ? "Making a new link…" : "Make a new link"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <form action={remove} className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            Make a new link
          </Button>
          <Button type="submit" size="sm" variant="ghost" disabled={busy}>
            {removing ? "Removing…" : "Remove link"}
          </Button>
        </form>
      )}
      <FormMessage
        error={made.error ?? removed.error}
        message={confirming ? undefined : made.message}
      />
    </div>
  );
}
