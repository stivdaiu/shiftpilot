import * as Sentry from "@sentry/nextjs";

// Starts Sentry on the server. Errors thrown in Server Components, route handlers and
// server actions are reported by onRequestError.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs")
    await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

export const onRequestError = Sentry.captureRequestError;
