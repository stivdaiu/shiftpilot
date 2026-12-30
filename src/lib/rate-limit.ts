import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { reportError } from "@/lib/sentry/report";

// Limits for pages that work without logging in (migration 0026). The database counts
// requests per "bucket" = what + a HASH of the visitor's IP (with a secret salt), so the
// IP itself is never stored, sent or logged.
// If counting fails, the request is ALLOWED: the limiter must never lock people out.

export const LIMITS = {
  login: { max: 10, perSeconds: 10 * 60 },
  signup: { max: 5, perSeconds: 60 * 60 },
  invite: { max: 20, perSeconds: 60 * 60 }, // joining with an invite link
  calendar: { max: 120, perSeconds: 60 * 60 },
  unsubscribe: { max: 30, perSeconds: 60 * 60 },
} as const;

type Limit = { max: number; perSeconds: number };

// The visitor's IP, as Vercel (or another proxy) passes it on.
export function clientIp(h: Headers) {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip")?.trim() || "unknown";
}

// "login:3f9a…": the name and a hash of the IP and the salt.
export function rateKey(name: string, ip: string, salt: string) {
  return `${name}:${createHash("sha256")
    .update(ip + salt)
    .digest("hex")}`;
}

// Seconds until the current window ends (the database uses windows of perSeconds,
// counted from 1970).
export const retryAfter = (perSeconds: number, now = Date.now()) =>
  perSeconds - (Math.floor(now / 1000) % perSeconds);

export async function rateLimit(
  name: keyof typeof LIMITS,
  { max, perSeconds }: Limit = LIMITS[name],
): Promise<{ ok: boolean; retryAfter: number }> {
  const allowed = { ok: true, retryAfter: 0 };
  const admin = createAdminClient();
  if (!admin) return allowed; // no secret key on this server (local dev)
  const key = rateKey(
    name,
    clientIp(await headers()),
    process.env.RATE_LIMIT_SALT ?? "",
  );
  const { data, error } = await admin.rpc("hit_rate_limit", {
    bucket_key: key,
    max_hits: max,
    per_seconds: perSeconds,
  });
  if (error) {
    reportError("rate_limit", error);
    return allowed;
  }
  return data === false
    ? { ok: false, retryAfter: retryAfter(perSeconds) }
    : allowed;
}

// For API routes: 429 with Retry-After.
export const tooManyRequests = (seconds: number) =>
  new Response("Too many requests. Please try again later.", {
    status: 429,
    headers: {
      "Retry-After": String(seconds),
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
