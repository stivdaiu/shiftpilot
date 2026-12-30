import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Pages that need a logged-in user.
const PROTECTED = [
  "/dashboard",
  "/onboarding",
  "/schedule",
  "/settings",
  "/team",
  "/time-off",
];
// Pages only for logged-out users.
const AUTH_PAGES = ["/login", "/signup"];

// Runs before every page: refreshes the login session cookie
// and redirects users to the right place. `pageHeaders` are the request's headers for
// the page (with the CSP and its nonce, see src/proxy.ts).
export async function updateSession(
  request: NextRequest,
  pageHeaders: Headers,
) {
  let response = NextResponse.next({ request: { headers: pageHeaders } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          pageHeaders.set("cookie", request.headers.get("cookie") ?? "");
          response = NextResponse.next({ request: { headers: pageHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // Verifies the login token. Don't put other code between createServerClient and this line.
  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = !!data?.claims;

  // Server Actions are POSTs to the current page. Redirecting one here sends
  // back an HTML page the client can't read ("An unexpected response was
  // received from the server"), e.g. clicking Log out after the session ended.
  // Let them through: each action checks the user itself (and the database
  // enforces RLS), and can call redirect() in a way the client understands.
  if (request.headers.has("next-action")) return response;

  const path = request.nextUrl.pathname;
  const redirectTo = (target: string) => {
    const url = request.nextUrl.clone();
    url.pathname = target;
    url.search = "";
    return NextResponse.redirect(url);
  };

  if (!isLoggedIn && PROTECTED.some((p) => path.startsWith(p))) {
    return redirectTo("/login");
  }
  if (isLoggedIn && AUTH_PAGES.some((p) => path.startsWith(p))) {
    return redirectTo("/dashboard");
  }

  return response;
}
