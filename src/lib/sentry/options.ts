import { scrubEvent } from "@/lib/sentry/scrub";

// The same Sentry settings for the browser, the server and the edge runtime.
// With no DSN (local dev, CI) Sentry is off and sends nothing.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

export const sentryOptions = {
  dsn,
  enabled: Boolean(dsn),
  sendDefaultPii: false,
  // Nothing personal: no user, cookies, headers, bodies, query strings, AI prompts or
  // answers, database values or variables. scrubEvent() checks again before sending.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,
  beforeSend: scrubEvent,
  beforeSendTransaction: scrubEvent,
};
