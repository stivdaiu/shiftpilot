"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { UIMessage } from "ai";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowUp,
  BookOpen,
  Check,
  CircleAlert,
  Plus,
  Square,
} from "lucide-react";
import type { LeaveProposal, PrepareResult } from "@/lib/ai/leave-tools";
import type {
  HandbookSource,
  SearchHandbookResult,
} from "@/lib/ai/policy-tools";
import { formatRange } from "@/lib/leave";
import { isDate, weekLabel } from "@/lib/schedule";
import type { Locale } from "@/i18n/locales";
import { Button } from "@/components/button";
import { cn } from "@/lib/utils";
import {
  sendProposedLeave,
  type SendResult,
} from "@/app/(app)/time-off/assistant/actions";
import { useAssistant } from "./assistant-context";

// The questions are in the messages: assistant.suggestions.<key>.
const SUGGESTIONS = [
  "daysLeft",
  "nextFriday",
  "doctorNote",
  "overtime",
] as const;

// What the user sees while a tool runs, and after it finished:
// assistant.tools.<name>.running / .done in the messages.
const TOOLS = [
  "get_holiday_balance",
  "count_working_days",
  "list_public_holidays",
  "list_my_requests",
  "check_team_availability",
  "prepare_leave_request",
  "get_my_shifts",
  "get_day_schedule",
  "get_week_schedule",
  "find_cover",
  "get_swaps",
  "search_handbook",
] as const;
type ToolName = (typeof TOOLS)[number];
const isTool = (name: string): name is ToolName =>
  (TOOLS as readonly string[]).includes(name);

// The conversation. Used in the floating panel and on the full page; both show the same chat.
export function ChatView({ variant }: { variant: "panel" | "page" }) {
  const t = useTranslations("assistant");
  const { chat, busy, ask, newChat, pastIds } = useAssistant();
  const { messages, status, stop, error } = chat;
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  // In the panel, start typing right away.
  useEffect(() => {
    if (variant === "panel") inputRef.current?.focus();
  }, [variant]);

  function send(text: string) {
    if (!text.trim() || busy) return;
    ask(text);
    setInput("");
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col",
        variant === "panel"
          ? "flex-1"
          : "h-[calc(100dvh-17rem)] min-h-[28rem] rounded-xl border border-line bg-surface",
      )}
    >
      <div
        ref={scrollRef}
        className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center">
            <p className="type-display text-2xl text-ink">
              {t("chat.emptyTitle")}
            </p>
            <p className="mt-2 max-w-prose text-sm text-muted">
              {t("chat.emptyBody")}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {SUGGESTIONS.map((key) => t(`suggestions.${key}`)).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-full border border-line bg-canvas px-3.5 py-2 text-left text-sm text-ink hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <Message key={m.id} message={m} past={pastIds.has(m.id)} />
          ))
        )}

        {status === "submitted" && (
          <p className="text-sm text-muted">{t("chat.thinking")}</p>
        )}
        {error && (
          <p
            role="alert"
            className="flex items-center gap-2 text-sm text-danger"
          >
            <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            {readError(error, t("chat.error"))}
          </p>
        )}
      </div>

      {messages.length > 0 && (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-1.5 text-xs text-muted">
          <span>{t("chat.private")}</span>
          <button
            type="button"
            onClick={newChat}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-semibold text-ink hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {t("chat.newChat")}
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-end gap-2 border-t border-line p-3"
      >
        <label className="sr-only" htmlFor={`chat-input-${variant}`}>
          {t("chat.message")}
        </label>
        <textarea
          id={`chat-input-${variant}`}
          ref={inputRef}
          rows={1}
          maxLength={1000}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder={t("chat.placeholder")}
          className="max-h-40 min-h-11 flex-1 resize-none rounded-lg border border-line bg-canvas px-3 py-2.5 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
        {busy ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => stop()}
            aria-label={t("chat.stop")}
          >
            <Square className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <Button
            type="submit"
            disabled={!input.trim()}
            aria-label={t("chat.send")}
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </Button>
        )}
      </form>
    </div>
  );
}

// The server sends JSON errors like {"error": "..."}; show just the sentence.
function readError(error: Error, fallback: string) {
  try {
    return (JSON.parse(error.message) as { error?: string }).error ?? fallback;
  } catch {
    return fallback;
  }
}

function Message({ message, past }: { message: UIMessage; past: boolean }) {
  const t = useTranslations("assistant.tools");
  const locale = useLocale();
  if (message.role === "user") {
    const text = message.parts
      .map((p) => (p.type === "text" ? p.text : ""))
      .join("");
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-panel px-4 py-2.5 text-white">
          {text}
        </p>
      </div>
    );
  }

  // Handbook sections found in this answer, by ref (S1, S2…). The answer cites them as [S1].
  const found = new Map<string, HandbookSource>();
  for (const part of message.parts) {
    const tool = part as {
      type: string;
      state?: string;
      output?: SearchHandbookResult;
    };
    if (
      tool.type === "tool-search_handbook" &&
      tool.state === "output-available"
    ) {
      for (const source of tool.output?.sources ?? [])
        found.set(source.ref, source);
    }
  }
  // Number the cited sections 1, 2, 3… in the order the answer first uses them.
  const cited: HandbookSource[] = [];
  const numberOf = (ref: string) => {
    const source = found.get(ref);
    if (!source) return null; // a ref the search didn't return is never shown as a source
    if (!cited.includes(source)) cited.push(source);
    return cited.indexOf(source) + 1;
  };

  return (
    <div className="flex max-w-[92%] flex-col gap-2">
      {message.parts.map((part, i) => {
        if (part.type === "text") {
          return (
            <p key={i} className="whitespace-pre-wrap text-ink">
              {withCitations(part.text, numberOf, locale)}
            </p>
          );
        }
        if (!part.type.startsWith("tool-")) return null;

        const name = part.type.slice(5);
        const tool = part as { state: string; output?: unknown };
        if (
          name === "prepare_leave_request" &&
          tool.state === "output-available"
        ) {
          const result = tool.output as PrepareResult;
          return result.ok ? (
            <ProposalCard key={i} proposal={result.proposal} past={past} />
          ) : null;
        }
        const [running, done] = isTool(name)
          ? [t(`${name}.running`), t(`${name}.done`)]
          : [t("working"), t("done")];
        const finished =
          tool.state === "output-available" || tool.state === "output-error";
        return (
          <p key={i} className="flex items-center gap-1.5 text-xs text-muted">
            {finished ? (
              <Check className="size-3.5 text-leaf" aria-hidden="true" />
            ) : (
              <span className="size-1.5 animate-pulse rounded-full bg-amber" />
            )}
            {finished ? done : running}
          </p>
        );
      })}
      {cited.length > 0 && <Sources sources={cited} />}
    </div>
  );
}

// "…a doctor's note [S1]." -> "…a doctor's note ¹." with a small numbered marker.
// Refs are numbered while rendering, so the list under the answer uses the same numbers.
function withCitations(
  text: string,
  numberOf: (ref: string) => number | null,
  locale: Locale,
) {
  const pieces = text
    .replace(/\s+(\[S\d)/g, "$1")
    .split(/(\[S\d+(?:\s*,\s*S\d+)*\])/g);
  return pieces.map((piece, i) => {
    if (!/^\[S\d/.test(piece)) return withScheduleLinks(piece, i, locale);
    const numbers = [
      ...new Set(
        piece
          .match(/S\d+/g)!
          .map(numberOf)
          .filter((n): n is number => n !== null),
      ),
    ];
    return numbers.map((n) => (
      <sup
        key={`${i}-${n}`}
        className="ml-0.5 inline-flex size-4 items-center justify-center rounded-full bg-amber/20 text-[10px] font-bold text-ink"
      >
        <SourceLabel />
        {n}
      </sup>
    ));
  });
}

// "/schedule?week=2026-12-21" and "/schedule/swaps" in an answer become links. Only these
// addresses, nothing else.
function withScheduleLinks(text: string, key: number, locale: Locale) {
  const links = /(\/schedule\?week=\d{4}-\d{2}-\d{2}|\/schedule\/swaps\b)/g;
  return text.split(links).map((piece, i) => {
    const swaps = piece === "/schedule/swaps";
    if (!swaps && !piece.startsWith("/schedule?week=")) return piece;
    const week = piece.slice(-10);
    return (
      <Link
        key={`${key}-${i}`}
        href={piece}
        className="font-semibold text-ink underline underline-offset-2"
      >
        <ScheduleLinkText
          swaps={swaps}
          week={isDate(week) ? weekLabel(week, locale) : null}
        />
      </Link>
    );
  });
}

function SourceLabel() {
  const t = useTranslations("assistant.chat");
  return <span className="sr-only">{t("source")} </span>;
}

function ScheduleLinkText({
  swaps,
  week,
}: {
  swaps: boolean;
  week: string | null;
}) {
  const t = useTranslations("assistant.chat");
  if (swaps) return t("swapsLink");
  return week ? t("scheduleWeekLink", { week }) : t("scheduleLink");
}

// The handbook sections the answer used. Open one to read the exact text.
function Sources({ sources }: { sources: HandbookSource[] }) {
  const t = useTranslations("assistant.chat");
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
        <BookOpen className="size-3.5" aria-hidden="true" />
        {t("fromHandbook")}
      </p>
      {sources.map((s, i) => (
        <details
          key={s.ref}
          className="group rounded-lg border border-line bg-canvas text-sm"
        >
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50 [&::-webkit-details-marker]:hidden">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber/20 text-[11px] font-bold text-ink">
              {i + 1}
            </span>
            <span className="truncate font-semibold text-ink">
              {s.section ?? t("noHeading")}
            </span>
            <span className="truncate text-muted">{s.document}</span>
            <span className="ml-auto shrink-0 text-xs text-muted group-open:hidden">
              {t("show")}
            </span>
            <span className="ml-auto hidden shrink-0 text-xs text-muted group-open:inline">
              {t("hide")}
            </span>
          </summary>
          <blockquote className="border-t border-line px-3 py-2.5 text-text">
            {s.text}
          </blockquote>
        </details>
      ))}
    </div>
  );
}

// The prepared request. Nothing is sent until the employee presses the button.
// A card from an earlier visit (past) has no button: whether it was sent is on the Time off page.
function ProposalCard({
  proposal,
  past,
}: {
  proposal: LeaveProposal;
  past: boolean;
}) {
  const t = useTranslations("assistant.proposal");
  const locale = useLocale();
  const [result, setResult] = useState<SendResult | null>(null);
  const [pending, startSending] = useTransition();
  const done = result?.ok ? result : null;

  return (
    <div
      className={cn(
        "rounded-xl border p-4",
        !done
          ? "border-line bg-canvas"
          : done.status === "rejected"
            ? "border-amber/50 bg-amber/10"
            : "border-leaf/40 bg-leaf/5",
      )}
    >
      <p className="text-xs font-semibold text-muted">
        {proposal.leaveTypeName}
      </p>
      <p className="type-condensed mt-1 text-2xl font-semibold text-ink">
        {formatRange(proposal.startDate, proposal.endDate, true, locale)}
      </p>
      <p className="mt-1 text-sm text-muted">
        {proposal.remainingAfter !== null
          ? t("daysAndLeft", {
              count: proposal.days,
              left: proposal.remainingAfter,
            })
          : t("days", { count: proposal.days })}
      </p>
      {proposal.note && (
        <p className="mt-2 border-l-2 border-line pl-3 text-sm text-text">
          {proposal.note}
        </p>
      )}

      <div className="mt-4">
        {past && !done ? (
          <p className="text-sm text-muted">
            {t.rich("earlier", {
              link: (chunks) => (
                <Link
                  href="/time-off"
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
        ) : done ? (
          <p
            className={cn(
              "flex items-start gap-2 text-sm font-semibold",
              done.status === "rejected" ? "text-ink" : "text-leaf",
            )}
          >
            {done.status === "rejected" ? (
              <CircleAlert
                className="mt-0.5 size-4 shrink-0 text-amber"
                aria-hidden="true"
              />
            ) : (
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            )}
            {done.message}
          </p>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={pending}
            onClick={() =>
              startSending(async () =>
                setResult(await sendProposedLeave(proposal)),
              )
            }
          >
            {pending ? t("sending") : t("send")}
          </Button>
        )}
        {result && !result.ok && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {result.error}
          </p>
        )}
      </div>
    </div>
  );
}
