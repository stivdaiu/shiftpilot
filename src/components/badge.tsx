import { cn } from "@/lib/utils";

const TONES = {
  neutral: "bg-canvas text-muted ring-line",
  amber: "bg-amber/15 text-ink ring-amber/40",
  leaf: "bg-leaf/12 text-leaf ring-leaf/30",
  dusk: "bg-dusk/12 text-dusk ring-dusk/30",
  danger: "bg-danger/10 text-danger ring-danger/30",
} as const;

export type BadgeTone = keyof typeof TONES;

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}
