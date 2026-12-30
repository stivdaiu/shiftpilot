import * as Sentry from "@sentry/nextjs";

// Reports an unexpected error that the app handled itself (it showed a general "Something
// went wrong" instead of throwing), so it doesn't reach Sentry on its own.
// Only the area and the error's code are sent: never its message, which can hold names,
// emails or notes. Errors that are thrown are reported by onRequestError (instrumentation.ts).
export type ErrorArea =
  | "chat"
  | "email"
  | "schedule"
  | "swaps"
  | "time_off"
  | "team"
  | "calendar"
  | "rate_limit";

export function reportError(area: ErrorArea, error: unknown) {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : error instanceof Error
        ? error.name
        : "unknown";
  Sentry.captureException(new Error(`${area} failed (${code})`), {
    tags: { area, code },
  });
}
