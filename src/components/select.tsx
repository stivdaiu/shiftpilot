import { cn } from "@/lib/utils";

// A labeled dropdown that matches <Field>.
export function Select({
  label,
  hint,
  className,
  children,
  ...props
}: {
  label: string;
  hint?: string;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-ink">{label}</span>
      <select
        {...props}
        className={cn(
          "h-11 rounded-md border border-line bg-surface px-3 text-ink",
          "focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50",
          "disabled:cursor-not-allowed disabled:opacity-60",
          className,
        )}
      >
        {children}
      </select>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}
