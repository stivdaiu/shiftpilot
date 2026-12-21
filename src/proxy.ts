import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Run on every page except static files, images, the calendar feed and the email
  // addresses (calendar and mail apps aren't logged in: they have a token or a secret).
  matcher: [
    "/((?!api/calendar/|api/email/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
