"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUp, Sparkles } from "lucide-react";
import { plural } from "@/lib/leave";
import type { Role } from "@/lib/team";
import { useAssistant } from "./assistant-context";

const QUICK_QUESTIONS = [
  "How many days do I have left?",
  "Can I take next Friday off?",
  "Do I need a doctor's note when I'm sick?",
];

// The owner has no holiday balance and doesn't ask for time off, so other questions fit.
const OWNER_QUESTIONS = [
  "Who is off this week?",
  "When is the next public holiday?",
  "Is overtime paid extra?",
];

// Schedule questions: owner and HR have no shifts of their own; staff don't look for cover.
const NEXT_SHIFT = "When is my next shift?";
const PLANNER_QUESTIONS = [
  "Who works tomorrow evening?",
  "Who can cover Saturday 16:00–24:00?",
];

// At most 4, the schedule questions first.
function questionsFor(role: Role) {
  return [
    ...(role === "owner" || role === "hr" ? [] : [NEXT_SHIFT]),
    ...(role === "employee" ? [] : PLANNER_QUESTIONS),
    ...(role === "owner" ? OWNER_QUESTIONS : QUICK_QUESTIONS),
  ].slice(0, 4);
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
            ShiftPilot Assistant
          </h2>
          <p className="mt-2 max-w-md text-sm text-white/70">
            {owner
              ? "Ask who works or is off, about public holidays, or about the company’s rules."
              : "Ask about shifts and your holiday days, ask for time off, or ask about the company’s rules. It prepares requests, you send them."}
          </p>
        </div>
        {daysLeft !== null && (
          <Link href="/time-off" className="hover:opacity-90 sm:text-right">
            <span className="block text-4xl font-extrabold leading-none tracking-tight text-amber [font-stretch:118%]">
              {daysLeft}
            </span>
            <span className="text-xs text-white/70">
              {plural(daysLeft, "day")} left in {year}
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
          Ask the assistant
        </label>
        <input
          id="dashboard-ask"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={1000}
          autoComplete="off"
          placeholder={
            owner
              ? "e.g. Who is off next week?"
              : "e.g. Can I take 28–31 December off?"
          }
          className="h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-white/10 px-3 text-white placeholder:text-white/50 focus:border-amber focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
        <button
          type="submit"
          aria-label="Ask"
          disabled={!question.trim() || busy}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-amber text-on-amber hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber disabled:opacity-50"
        >
          <ArrowUp className="size-5" aria-hidden="true" />
        </button>
      </form>

      <ul className="mt-3 flex flex-wrap gap-2">
        {questionsFor(role).map((q) => (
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
