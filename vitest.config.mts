import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for the pure helpers: no Supabase, no network.
// The database tests (tests/db) run with node --test instead (npm run test:db).
export default defineConfig({
  resolve: {
    tsconfigPaths: true, // "@/..." from tsconfig.json
    alias: {
      // "server-only" throws outside the Next.js server; the helpers tested here don't
      // need the server, so it's the package's empty file in tests.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
