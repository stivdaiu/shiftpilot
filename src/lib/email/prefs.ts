import "server-only";
import { createClient } from "@/lib/supabase/server";

// Which emails a person wants (migration 0023). Everything is on until they change it.
export type EmailPrefs = {
  enabled: boolean;
  timeOff: boolean;
  approvals: boolean;
  swaps: boolean;
  schedule: boolean;
};

// The logged-in person's own settings.
export async function getMyEmailPrefs(): Promise<EmailPrefs> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_email_prefs").single();
  if (error) throw new Error(error.message);
  const p = data as {
    enabled: boolean;
    time_off: boolean;
    approvals: boolean;
    swaps: boolean;
    schedule: boolean;
  };
  return {
    enabled: p.enabled,
    timeOff: p.time_off,
    approvals: p.approvals,
    swaps: p.swaps,
    schedule: p.schedule,
  };
}
