import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry/options";

// The edge runtime (the proxy; loaded by src/instrumentation.ts).
Sentry.init(sentryOptions);
