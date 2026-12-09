import "server-only";

// Simple limit: 20 messages per person every 5 minutes.
// It lives in the server's memory, so on Vercel each server instance counts separately.
// Good enough to stop accidents and loops; a database-based limit can come later.
const WINDOW_MS = 5 * 60 * 1000;
const LIMIT = 20;
const hits = new Map<string, number[]>();

export function allowRequest(userKey: string) {
  const now = Date.now();
  const recent = (hits.get(userKey) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(userKey, recent);
    return false;
  }
  recent.push(now);
  hits.set(userKey, recent);
  return true;
}
