"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { NAV_ITEMS } from "./nav-items";

// The sidebar links. `pathname` decides which one is highlighted.
// Empty pathname = nothing highlighted (used while the page address loads).
export function SidebarLinks({ pathname }: { pathname: string }) {
  const t = useTranslations("nav");
  return (
    <nav aria-label={t("main")} className="flex flex-col gap-0.5 px-3">
      {NAV_ITEMS.map(({ href, key, icon: Icon, ready }) => {
        const label = t(key);
        const active = pathname.startsWith(href);
        if (!ready) {
          return (
            <span
              key={href}
              aria-disabled="true"
              title={t("soonTitle", { label })}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted/60 collapsed:justify-center"
            >
              <Icon className="size-[18px] shrink-0" aria-hidden="true" />
              <span className="truncate collapsed:sr-only">{label}</span>
              <span className="ml-auto rounded bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-muted collapsed:hidden">
                {t("soon")}
              </span>
            </span>
          );
        }
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            title={label}
            className={cn(
              "relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition",
              "focus-visible:outline-2 focus-visible:outline-amber collapsed:justify-center",
              active
                ? "bg-canvas text-ink"
                : "text-muted hover:bg-canvas hover:text-ink",
            )}
          >
            {active && (
              <span
                className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-amber"
                aria-hidden="true"
              />
            )}
            <Icon className="size-[18px] shrink-0" aria-hidden="true" />
            <span className="truncate collapsed:sr-only">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

// Phone tab bar at the bottom of the screen (staff mostly use phones).
export function TabLinks({ pathname }: { pathname: string }) {
  const t = useTranslations("nav");
  return (
    <nav
      aria-label={t("main")}
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {NAV_ITEMS.map(({ href, key, icon: Icon, ready }) => {
        const label = t(key);
        const active = pathname.startsWith(href);
        const classes = cn(
          "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
          active ? "text-ink" : "text-muted",
          !ready && "opacity-40",
        );
        const content = (
          <>
            <Icon className="size-5" aria-hidden="true" />
            {label}
          </>
        );
        return ready ? (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={classes}
          >
            {content}
          </Link>
        ) : (
          <span key={href} aria-disabled="true" className={classes}>
            {content}
          </span>
        );
      })}
    </nav>
  );
}

// These read the current address, so the layout wraps them in <Suspense>.
export function SidebarNav() {
  return <SidebarLinks pathname={usePathname()} />;
}

export function MobileTabBar() {
  return <TabLinks pathname={usePathname()} />;
}
