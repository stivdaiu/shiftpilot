import { cn } from "@/lib/utils";

// The mark: a sun rising over the horizon — the start of a shift.
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("size-8", className)}
    >
      <rect width="32" height="32" rx="8" fill="var(--ink)" />
      <path d="M8 21a8 8 0 0 1 16 0Z" fill="var(--amber)" />
      <rect
        x="5"
        y="21"
        width="22"
        height="2.5"
        rx="1.25"
        fill="var(--surface)"
      />
    </svg>
  );
}

export function Logo({
  className,
  wordmarkClassName,
}: {
  className?: string;
  wordmarkClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span
        className={cn(
          "text-lg font-bold tracking-tight text-ink [font-stretch:112%]",
          wordmarkClassName,
        )}
      >
        ShiftPilot
      </span>
    </span>
  );
}
