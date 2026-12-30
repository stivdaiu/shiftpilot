import type { Event } from "@sentry/nextjs";

// The last check before an event goes to Sentry: no cookies, headers, query strings,
// bodies or user, and no email addresses or secret tokens in any text. The secret part
// of an address becomes a placeholder: /api/calendar/<token> -> /api/calendar/[token].

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SECRET_PATHS: [RegExp, string][] = [
  [/\/api\/calendar\/[^/?#\s"']+/g, "/api/calendar/[token]"],
  [/\/invite\/[^/?#\s"']+/g, "/invite/[token]"],
];
// long hex or base64url strings: tokens, keys, JWT parts
const TOKEN = /\b[A-Za-z0-9_-]{32,}\b/g;
// "?t=…" after an address
const QUERY = /((?:https?:\/\/[^\s?#"']+|\/[^\s?#"']*))\?[^\s#"']*/g;

export function scrubText(text: string) {
  let out = text.replace(EMAIL, "[email]");
  for (const [re, to] of SECRET_PATHS) out = out.replace(re, to);
  return out.replace(QUERY, "$1").replace(TOKEN, "[token]");
}

// Every text in the event, however deep.
function scrubDeep(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value);
  if (depth > 12 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, scrubDeep(v, depth + 1)]),
  );
}

export function scrubEvent<T extends Event>(event: T): T {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.query_string;
    delete event.request.data;
    delete event.request.env;
  }
  delete event.user;
  delete event.server_name; // the machine's name
  return scrubDeep(event) as T;
}
