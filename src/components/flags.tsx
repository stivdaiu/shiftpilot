import type { Locale } from "@/i18n/locales";
import { cn } from "@/lib/utils";

// Small flags as inline SVG: Windows doesn't show flag emoji.
// Decorative: the language's name is always next to them, or in the button's label.

function Albania() {
  return (
    <svg viewBox="0 0 30 20">
      <rect width="30" height="20" fill="#e41e20" />
      {/* the double-headed eagle, simplified: two heads, spread wings, tail */}
      <path
        fill="#000"
        d="M15 6.4L14.3 4.6 13.6 2.8 12.4 2.4 10.9 3.1 12.3 3.6 12.9 4.4 13.2 6.4 12.4 7 9.4 3.6 6 3.4 7.6 5.2 5.8 5.8 7.6 7.2 6.2 7.9 8.2 9.1 7.2 10 9.6 10.6 11.6 11.4 12.8 12.4 11.4 15 13.4 14.4 13.8 16.8 15 16 16.2 16.8 16.6 14.4 18.6 15 17.2 12.4 18.4 11.4 20.4 10.6 22.8 10 21.8 9.1 23.8 7.9 22.4 7.2 24.2 5.8 22.4 5.2 24 3.4 20.6 3.6 17.6 7 16.8 6.4 17.1 4.4 17.7 3.6 19.1 3.1 17.6 2.4 16.4 2.8 15.7 4.6z"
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

// Same size for all three (3:2).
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
        "inline-flex h-3.5 w-5 shrink-0 overflow-hidden rounded-[2px] [&>svg]:h-full [&>svg]:w-full",
        className,
      )}
    >
      <Svg />
    </span>
  );
}
