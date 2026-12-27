"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Maximize2, Sparkles, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useAssistant } from "./assistant-context";
import { ChatView } from "./chat-view";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The floating AI button (bottom right) and the chat panel it opens.
// Keyboard: Ctrl+K / ⌘K opens or closes it, Esc closes it, Tab stays inside while it's open,
// and closing puts the focus back where it was.
export function AssistantPanel() {
  const t = useTranslations("assistant");
  const { isOpen, open, close, onFullPage, busy } = useAssistant();
  const dialogRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);

  // Ctrl+K / ⌘K anywhere in the app.
  useEffect(() => {
    if (onFullPage) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) close();
        else {
          returnFocusTo.current = document.activeElement as HTMLElement | null;
          open();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, open, close, onFullPage]);

  // When the panel closes, put the focus back (on the element that opened it, or the AI button).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !isOpen) {
      const target = returnFocusTo.current;
      const useTarget = target?.isConnected && target !== document.body;
      (useTarget ? target : launcherRef.current)?.focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  if (onFullPage) return null;

  // Esc closes; Tab and Shift+Tab go round inside the panel instead of leaving it.
  function onDialogKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab" || !dialogRef.current) return;
    const items = [
      ...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
    ];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      {!isOpen && (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => {
            returnFocusTo.current = launcherRef.current;
            open();
          }}
          aria-label={t("open")}
          aria-keyshortcuts="Control+K Meta+K"
          className="fixed bottom-24 right-4 z-40 flex items-center gap-2 rounded-full bg-panel py-3 pl-3 pr-4 font-semibold text-white shadow-lg ring-1 ring-amber/40 transition hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber lg:bottom-6 lg:right-6"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-amber text-on-amber">
            <Sparkles
              className={cn("size-4", busy && "animate-pulse")}
              aria-hidden="true"
            />
          </span>
          <span className="hidden sm:inline">{t("name")}</span>
        </button>
      )}

      {isOpen && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby="assistant-panel-title"
          onKeyDown={onDialogKeyDown}
          className="fixed inset-0 z-50 flex flex-col bg-surface sm:inset-auto sm:bottom-4 sm:right-4 sm:top-4 sm:w-[26rem] sm:rounded-2xl sm:border sm:border-line sm:shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2
              id="assistant-panel-title"
              className="flex items-center gap-2 font-semibold text-ink"
            >
              <span className="flex size-7 items-center justify-center rounded-md bg-amber text-on-amber">
                <Sparkles className="size-3.5" aria-hidden="true" />
              </span>
              {t("name")}
            </h2>
            <div className="flex items-center gap-1">
              <Link
                href="/time-off/assistant"
                onClick={close}
                aria-label={t("fullPage")}
                className="rounded-md p-2 text-muted hover:bg-canvas hover:text-ink"
              >
                <Maximize2 className="size-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={close}
                aria-label={t("close")}
                className="rounded-md p-2 text-muted hover:bg-canvas hover:text-ink"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
          <ChatView variant="panel" />
        </div>
      )}
    </>
  );
}
