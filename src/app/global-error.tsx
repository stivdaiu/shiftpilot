"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

// Shown only when the root layout itself fails, so there are no translations, styles or
// theme here: the text is in all three languages and the colours follow the system.
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { area: "page" } });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "system-ui, sans-serif",
          colorScheme: "light dark",
        }}
      >
        <title>ShiftPilot</title>
        <main
          style={{
            maxWidth: "26rem",
            margin: "15vh auto 0",
            padding: "0 1.25rem",
            lineHeight: 1.5,
          }}
        >
          <p style={{ fontWeight: 700 }}>ShiftPilot</p>
          <h1 style={{ fontSize: "1.4rem", lineHeight: 1.3 }}>
            Something went wrong.
          </h1>
          <p lang="sq">Diçka shkoi keq.</p>
          <p lang="it">Qualcosa è andato storto.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              padding: ".75rem 1.25rem",
              border: 0,
              borderRadius: 6,
              background: "#f2a93b",
              color: "#16223a",
              font: "inherit",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again · Provoni përsëri · Riprova
          </button>
        </main>
      </body>
    </html>
  );
}
