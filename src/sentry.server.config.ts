import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry/options";

// The Node.js server (loaded by src/instrumentation.ts).
Sentry.init({
  ...sentryOptions,
  _experiments: { agentSetupComplete: true },
});
