import { cn } from "@/lib/utils";

// A labeled input used in all forms. `hint` explains the field in one line.
export function Field({
  label,
  hint,
  className,
  ...props
}: {
  label: string;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-ink">{label}</span>
      <input
        {...props}
        className={cn(
          "h-11 rounded-md border border-line bg-surface px-3 text-ink placeholder:text-muted/70",
          "focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50",
          "disabled:cursor-not-allowed disabled:opacity-60 read-only:bg-canvas read-only:text-muted",
          className,
        )}
      />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}
