import "server-only";

// Sends emails with Resend. Never log an address, a token or the key: errors only say
// what kind of problem it was.

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
};
export type SendResult = { ok: boolean; error?: string };

export const MAX_BATCH = 100; // Resend's limit for one batch call

const TIMEOUT_MS = 10_000;

// The key, the sender and the app's address (for the links) are all needed.
export function emailIsConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.APP_URL,
  );
}

// `idempotencyKey`: Resend sends an email with the same key only once (for 24 hours).
export function sendEmail(
  email: Email,
  idempotencyKey?: string,
): Promise<SendResult> {
  return post("/emails", toResend(email), idempotencyKey);
}

// Up to MAX_BATCH emails in one call: all of them are accepted, or none.
export function sendBatch(emails: Email[]): Promise<SendResult> {
  return post("/emails/batch", emails.map(toResend));
}

const toResend = (e: Email) => ({
  from: process.env.EMAIL_FROM,
  to: [e.to],
  subject: e.subject.replace(/\s+/g, " ").trim(), // one line
  html: e.html,
  text: e.text,
  headers: e.headers,
});

async function post(
  path: string,
  body: unknown,
  idempotencyKey?: string,
): Promise<SendResult> {
  if (!emailIsConfigured()) return { ok: false, error: "not configured" };
  try {
    const res = await fetch(`https://api.resend.com${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return { ok: true };
    // Only the kind of error ("validation_error"): the message can contain an address.
    const { name } = (await res.json().catch(() => ({}))) as { name?: unknown };
    return {
      ok: false,
      error: `Resend ${res.status}${typeof name === "string" ? ` ${name}` : ""}`,
    };
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    return { ok: false, error: timedOut ? "timed out" : "network error" };
  }
}
