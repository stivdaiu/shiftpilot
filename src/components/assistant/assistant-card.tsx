"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUp, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Role } from "@/lib/team";
import { useAssistant } from "./assistant-context";

// The questions are in the messages: assistant.questions.<key>.
const QUICK_QUESTIONS = ["daysLeft", "nextFriday", "doctorNote"] as const;

// The owner has no holiday balance and doesn't ask for time off, so other questions fit.
const OWNER_QUESTIONS = ["whoOff", "nextHoliday", "overtime"] as const;

// Schedule questions: owner and HR have no shifts of their own; staff don't look for cover.
const NEXT_SHIFT = "nextShift";
const PLANNER_QUESTIONS = ["tomorrowEvening", "coverSaturday"] as const;

type Question =
  | (typeof QUICK_QUESTIONS)[number]
  | (typeof OWNER_QUESTIONS)[number]
  | (typeof PLANNER_QUESTIONS)[number]
  | typeof NEXT_SHIFT;

// At most 4, the schedule questions first.
function questionsFor(role: Role): Question[] {
  const all: Question[] = [
    ...(role === "owner" || role === "hr" ? [] : ([NEXT_SHIFT] as const)),
    ...(role === "employee" ? [] : PLANNER_QUESTIONS),
    ...(role === "owner" ? OWNER_QUESTIONS : QUICK_QUESTIONS),
  ];
  return all.slice(0, 4);
}

// The assistant on the dashboard: type here and the chat opens beside the page with the answer.
export function AssistantCard({
  daysLeft,
  year,
  role,
}: {
  daysLeft: number | null;
  year: number;
  role: Role;
}) {
  const t = useTranslations("assistant");
  const owner = role === "owner";
  const { open, busy } = useAssistant();
  const [question, setQuestion] = useState("");

  return (
    <section
      aria-labelledby="assistant-heading"
      className="rounded-xl bg-panel p-5 text-white ring-1 ring-amber/30 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="assistant-heading"
            className="flex items-center gap-2 font-semibold"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-amber text-on-amber">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            {t("name")}
          </h2>
          <p className="mt-2 max-w-md text-sm text-white/70">
            {owner ? t("introOwner") : t("intro")}
          </p>
        </div>
        {daysLeft !== null && (
          <Link href="/time-off" className="hover:opacity-90 sm:text-right">
            <span className="block text-4xl font-extrabold leading-none tracking-tight text-amber [font-stretch:118%]">
              {daysLeft}
            </span>
            <span className="text-xs text-white/70">
              {t("daysLeft", { count: daysLeft, year })}
            </span>
          </Link>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!question.trim() || busy) return;
          open(question);
          setQuestion("");
        }}
        className="mt-5 flex gap-2"
      >
        <label htmlFor="dashboard-ask" className="sr-only">
          {t("askLabel")}
        </label>
        <input
          id="dashboard-ask"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={1000}
          autoComplete="off"
          placeholder={owner ? t("placeholderOwner") : t("placeholder")}
          className="h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-white/10 px-3 text-white placeholder:text-white/50 focus:border-amber focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
        <button
          type="submit"
          aria-label={t("ask")}
          disabled={!question.trim() || busy}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-amber text-on-amber hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber disabled:opacity-50"
        >
          <ArrowUp className="size-5" aria-hidden="true" />
        </button>
      </form>

      <ul className="mt-3 flex flex-wrap gap-2">
        {questionsFor(role)
          .map((key) => t(`questions.${key}`))
          .map((q) => (
            <li key={q}>
              <button
                type="button"
                disabled={busy}
                onClick={() => open(q)}
                className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:border-amber hover:text-white disabled:opacity-50"
              >
                {q}
              </button>
            </li>
          ))}
      </ul>
    </section>
  );
}
