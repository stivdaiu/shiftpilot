"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Logo } from "@/components/logo";

// The logo at the top of the sidebar, linking to the dashboard. A client component, so
// the app's frame stays instant: it takes the text from the provider and never waits
// for the language on a navigation.
export function HomeLink() {
  const t = useTranslations("nav");
  return (
    <Link
      href="/dashboard"
      aria-label={t("home")}
      className="rounded-md px-3 py-3 focus-visible:outline-2 focus-visible:outline-amber collapsed:px-2"
    >
      <Logo wordmarkClassName="collapsed:hidden" />
    </Link>
  );
}
