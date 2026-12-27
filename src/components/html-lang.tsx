"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";

// Keeps <html lang> right after a language change, and for a logged-in person whose
// saved language isn't in this browser's cookie yet (the script in <head> reads the cookie).
export function HtmlLang() {
  const locale = useLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
