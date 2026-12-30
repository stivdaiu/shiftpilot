// The Content-Security-Policy for every page, set by src/proxy.ts with a new nonce for
// each request. Only scripts with that nonce run ('strict-dynamic' lets them load the
// app's other chunks). A nonce can't be in a page that was prerendered at build time,
// so the root layout opts out of static shells (instant = false): every page renders
// per request. Data goes only to this app, Supabase (also Realtime) and Sentry.

// "https://abc.supabase.co" -> the same address and its wss:// twin (Realtime).
function supabaseHosts(url: string | undefined) {
  if (!url || !URL.canParse(url)) return { https: "", wss: "" };
  const origin = new URL(url).origin;
  return { https: origin, wss: origin.replace(/^http/, "ws") };
}

// The DSN "https://key@o1.ingest.sentry.io/2" -> "https://o1.ingest.sentry.io".
export function sentryIngest(dsn: string | undefined) {
  if (!dsn || !URL.canParse(dsn)) return "";
  const { protocol, host } = new URL(dsn);
  return `${protocol}//${host}`;
}

export function contentSecurityPolicy({
  nonce,
  dev,
  appUrl = "",
  supabaseUrl,
  sentryDsn,
}: {
  nonce: string;
  dev: boolean;
  appUrl?: string;
  supabaseUrl?: string;
  sentryDsn?: string;
}) {
  const supabase = supabaseHosts(supabaseUrl);
  const sentry = sentryIngest(sentryDsn);
  const list = (...items: string[]) => items.filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    // 'unsafe-eval' only in dev: React uses it there to show server errors
    `script-src ${list("'self'", `'nonce-${nonce}'`, "'strict-dynamic'", dev ? "'unsafe-eval'" : "")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${list("'self'", "data:", "blob:", supabase.https)}`,
    "font-src 'self' data:",
    `connect-src ${list("'self'", supabase.https, supabase.wss, sentry)}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    // not when the app runs on http (localhost): the browser would ask for https and fail
    ...(appUrl.startsWith("http://") ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
