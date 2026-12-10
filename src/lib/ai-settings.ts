import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AiSettings = {
  enabled: boolean;
  maxDays: number;
  minNoticeDays: number;
  maxTeamOffPct: number;
  guidelines: string;
  leaveTypes: { id: string; name: string; aiDecides: boolean }[];
};

export async function getAiSettings(companyId: string): Promise<AiSettings> {
  const supabase = await createClient();
  const [{ data: c, error }, { data: types, error: e2 }] = await Promise.all([
    supabase
      .from("companies")
      .select(
        "ai_approvals, ai_max_days, ai_min_notice_days, ai_max_team_off_pct, ai_guidelines",
      )
      .eq("id", companyId)
      .single(),
    supabase
      .from("leave_types")
      .select("id, name, ai_decides")
      .eq("is_active", true)
      .order("sort_order"),
  ]);
  if (error) throw new Error(error.message);
  if (e2) throw new Error(e2.message);
  return {
    enabled: c.ai_approvals,
    maxDays: c.ai_max_days,
    minNoticeDays: c.ai_min_notice_days,
    maxTeamOffPct: c.ai_max_team_off_pct,
    guidelines: c.ai_guidelines ?? "",
    leaveTypes: types.map((t) => ({
      id: t.id,
      name: t.name,
      aiDecides: t.ai_decides,
    })),
  };
}

// AI approvals need the AI key AND the Supabase secret key on the server.
export const aiApprovalsReady = () =>
  Boolean(process.env.SUPABASE_SECRET_KEY) &&
  Boolean(
    (process.env.AI_PROVIDER ?? "anthropic") === "openai"
      ? process.env.OPENAI_API_KEY
      : process.env.ANTHROPIC_API_KEY,
  );

export type AiStats = {
  approved: number;
  rejected: number;
  escalated: number;
  changed: number;
};

// What ShiftPilot AI did in the last `days` days. Owner/HR see every request (RLS).
// The page calls io() first, because the result depends on the current time.
export async function getAiStats(days = 30): Promise<AiStats> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .select("ai_status, decided_by_ai")
    .not("ai_status", "is", null)
    .gte("ai_decided_at", since);
  if (error) throw new Error(error.message);
  const stats: AiStats = { approved: 0, rejected: 0, escalated: 0, changed: 0 };
  for (const r of data) {
    if (r.ai_status === "escalated") stats.escalated++;
    else if (!r.decided_by_ai)
      stats.changed++; // a person changed it, or the employee asked for a review
    else if (r.ai_status === "approved") stats.approved++;
    else stats.rejected++;
  }
  return stats;
}
