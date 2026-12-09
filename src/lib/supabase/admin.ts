import "server-only";
import { createClient } from "@supabase/supabase-js";

// A Supabase client with the SECRET key. It skips Row Level Security, so it must
// only run on the server and only for jobs the user isn't allowed to do themselves
// (like recording the AI's decision). Never import this in a client component.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
