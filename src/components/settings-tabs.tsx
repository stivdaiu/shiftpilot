import Link from "next/link";
import { cn } from "@/lib/utils";

// "My account" for everyone; "Company", "AI settings" and "Handbook" only for owners and HR.
export function SettingsTabs({
  active,
  showCompany,
}: {
  active: "account" | "company" | "ai" | "handbook";
  showCompany: boolean;
}) {
  if (!showCompany) return null;
  const tabs = [
    {
      key: "account",
      href: "/settings",
      label: "My account",
      short: "Account",
    },
    {
      key: "company",
      href: "/settings/company",
      label: "Company",
      short: "Company",
    },
    { key: "ai", href: "/settings/ai", label: "AI settings", short: "AI" },
    {
      key: "handbook",
      href: "/settings/handbook",
      label: "Handbook",
      short: "Handbook",
    },
  ] as const;

  return (
    <nav aria-label="Settings" className="mt-6 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? "page" : undefined}
          className={cn(
            "-mb-px shrink-0 whitespace-nowrap border-b-2 px-2.5 py-2.5 sm:px-4 text-sm font-semibold transition",
            active === t.key
              ? "border-amber text-ink"
              : "border-transparent text-muted hover:text-ink",
          )}
        >
          {/* Shorter names on phones, so all tabs fit on one line */}
          <span className="sm:hidden">{t.short}</span>
          <span className="hidden sm:inline">{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
