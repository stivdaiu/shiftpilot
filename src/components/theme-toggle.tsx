"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  THEME_EVENT,
  THEME_STORAGE_KEY,
  type Theme,
} from "@/components/theme-state";

const DARK_QUERY = "(prefers-color-scheme: dark)";

// Re-read the theme when the toggle changes it, or when the system setting changes.
function subscribe(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener("change", onChange);
  window.addEventListener(THEME_EVENT, onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener(THEME_EVENT, onChange);
  };
}

// The theme on screen: the saved choice on <html>, otherwise the system setting.
function getSnapshot(): Theme {
  const saved = document.documentElement.dataset.theme;
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function getServerSnapshot(): Theme {
  return "light";
}

// Switches between light and dark. Same look and size as the notifications bell.
export function ThemeToggle() {
  const t = useTranslations("common.theme");
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? t("toDark") : t("toLight");
  const Icon = theme === "dark" ? Sun : Moon;

  function toggle() {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // storage blocked (private mode): the theme still changes for this visit
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="relative flex size-9 items-center justify-center rounded-md text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber"
    >
      {/* The icon shows the theme you switch to */}
      <Icon className="size-[18px]" aria-hidden="true" />
    </button>
  );
}
