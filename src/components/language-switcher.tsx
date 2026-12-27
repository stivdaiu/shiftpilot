"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Flag } from "@/components/flags";
import { setLanguage } from "@/i18n/actions";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/i18n/locales";
import { cn } from "@/lib/utils";

// The current language's flag; opens a small menu with the three languages.
// Same look and size as the theme toggle and the bell.
export function LanguageSwitcher() {
  const t = useTranslations("common");
  const current = useLocale() as Locale;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  // Close on Escape (focus back to the button) or a click outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  function choose(lang: Locale) {
    setOpen(false);
    buttonRef.current?.focus();
    if (lang === current) return;
    startTransition(async () => {
      await setLanguage(lang);
      router.refresh();
    });
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={t("language")}
        title={`${t("language")}: ${LOCALE_NAMES[current]}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={pending}
        className="relative flex size-9 items-center justify-center rounded-md text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber disabled:opacity-60"
      >
        <Flag locale={current} />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute right-0 top-11 z-50 w-44 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-xl"
        >
          <ul className="flex flex-col">
            {LOCALES.map((lang) => (
              <li key={lang}>
                <button
                  type="button"
                  lang={lang}
                  onClick={() => choose(lang)}
                  aria-current={lang === current ? "true" : undefined}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-ink transition hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-none",
                    lang === current && "font-semibold",
                  )}
                >
                  <Flag locale={lang} />
                  <span className="flex-1">{LOCALE_NAMES[lang]}</span>
                  {lang === current && (
                    <Check className="size-4 text-ink" aria-hidden="true" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
