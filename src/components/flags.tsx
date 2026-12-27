import type { Locale } from "@/i18n/locales";
import { cn } from "@/lib/utils";

// Small flags as inline SVG: Windows doesn't show flag emoji.
// Decorative: the language's name is always next to them, or in the button's label.

function Albania() {
  return (
    <svg viewBox="0 0 30 20">
      <rect width="30" height="20" fill="#e41e20" />
      {/* the double-headed eagle, simplified */}
      <path
        fill="#000"
        d="M15 4.2l1.2 1.6 1.9-.9-.4 2 2.3-.6-.9 2 2.2.4-1.8 1.4 1.6 1.5-2.2.2.6 2-2-.9-.7 2.1L15 15.5l-1.8 1.5-.7-2.1-2 .9.6-2-2.2-.2 1.6-1.5L8.7 10.7l2.2-.4-.9-2 2.3.6-.4-2 1.9.9z"
      />
    </svg>
  );
}

function UnitedKingdom() {
  return (
    <svg viewBox="0 0 60 30">
      <clipPath id="flag-gb-clip">
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path
        d="M0,0 L60,30 M60,0 L0,30"
        clipPath="url(#flag-gb-clip)"
        stroke="#c8102e"
        strokeWidth="4"
      />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" strokeWidth="6" />
    </svg>
  );
}

function Italy() {
  return (
    <svg viewBox="0 0 3 2">
      <rect width="1" height="2" fill="#009246" />
      <rect x="1" width="1" height="2" fill="#fff" />
      <rect x="2" width="1" height="2" fill="#ce2b37" />
    </svg>
  );
}

const FLAGS: Record<Locale, () => React.JSX.Element> = {
  sq: Albania,
  en: UnitedKingdom,
  it: Italy,
};

// Same size for all three (3:2), with a thin edge so white parts show on white.
export function Flag({
  locale,
  className,
}: {
  locale: Locale;
  className?: string;
}) {
  const Svg = FLAGS[locale];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-3.5 w-5 shrink-0 overflow-hidden rounded-[2px] ring-1 ring-black/15 [&>svg]:h-full [&>svg]:w-full",
        className,
      )}
    >
      <Svg />
    </span>
  );
}
