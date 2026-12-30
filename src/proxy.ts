import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { contentSecurityPolicy } from "@/lib/csp";

export async function proxy(request: NextRequest) {
  // A new nonce for every page. Next.js reads it from the request's CSP header and puts
  // it on its own scripts; the root layout puts it on ours (read with headers()).
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy({
    nonce,
    dev: process.env.NODE_ENV === "development",
    appUrl: process.env.APP_URL,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);

  const response = await updateSession(request, headers);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Run on every page except static files, images, the calendar feed and the email
  // addresses (calendar and mail apps aren't logged in: they have a token or a secret).
  matcher: [
    "/((?!api/calendar/|api/email/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
