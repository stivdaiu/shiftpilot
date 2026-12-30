import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import "./globals.css";
import { SIDEBAR_INIT_SCRIPT } from "@/components/app-shell/sidebar-state";
import { THEME_INIT_SCRIPT } from "@/components/theme-state";
import { HtmlLang } from "@/components/html-lang";
import { LANG_INIT_SCRIPT } from "@/i18n/locales";

const archivo = localFont({
  src: "../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});

export const metadata: Metadata = {
  title: "ShiftPilot",
  description:
    "Shift and holiday management for teams, with an assistant that handles the requests.",
};

// Every page renders per request: the CSP nonce (src/proxy.ts) is new each time, and a
// page prerendered at build time couldn't carry it.
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // suppressHydrationWarning: the scripts below may add data-theme, data-sidebar and
    // the saved language before React loads.
    <html
      lang="en"
      className={`${archivo.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Saved light/dark theme, applied before the first paint (no flash) */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        {/* Saved language for <html lang>; HtmlLang keeps it right after that */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: LANG_INIT_SCRIPT }}
        />
      </head>
      <body className="flex min-h-full flex-col">
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: SIDEBAR_INIT_SCRIPT }}
        />
        {/* The language comes from the request (account, cookie or browser) */}
        <Suspense>
          <NextIntlClientProvider>
            <HtmlLang />
            {children}
          </NextIntlClientProvider>
        </Suspense>
      </body>
    </html>
  );
}
