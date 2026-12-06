import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";

// Supabase client for server code (server components, server actions, API routes).
// It reads and writes the login session from cookies.
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase checks token expiry with Date.now(). io() tells Next.js that
  // time-based work follows, so this runs per request and is never prerendered.
  await io();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a server component, where cookies can't be set.
            // Safe to ignore: the proxy refreshes the session.
          }
        },
      },
    },
  );
}
