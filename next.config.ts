import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// The language setup lives in src/i18n/request.ts (no /sq/... addresses).
const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The address of a calendar feed or an unsubscribe link holds a secret token: keep it
  // out of the dev log.
  logging: { incomingRequests: { ignore: [/^\/api\/(calendar|email)\//] } },
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
