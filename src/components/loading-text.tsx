"use client";

import { useTranslations } from "next-intl";

// "Loading…" in the user's language, for loading.tsx files. A client component, so
// the loading screen itself never waits for the language.
export function LoadingText() {
  const t = useTranslations("common");
  return <p className="m-auto text-sm text-muted">{t("loading")}</p>;
}
