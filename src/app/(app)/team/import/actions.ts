"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { emailInvites } from "@/lib/email/invites";
import { emailIsConfigured } from "@/lib/email/send";
import { getCurrentEmployee } from "@/lib/auth";
import { importEmployeeSchema } from "@/lib/team";
import { todayIn } from "@/lib/dates";

export type ImportResult = {
  error?: string;
  added?: number;
  notEmailed?: number; // invites that couldn't be emailed; undefined = emails aren't set up
  skipped?: { line: number; who: string; reason: string }[];
};

const MAX_ROWS = 500;

export async function importEmployees(records: unknown): Promise<ImportResult> {
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr"))
    return { error: "Only owners and HR can import people." };

  const list = z
    .array(z.record(z.string(), z.string().optional()))
    .max(MAX_ROWS)
    .safeParse(records);
  if (!list.success)
    return { error: `The file must have at most ${MAX_ROWS} people.` };

  const supabase = await createClient();
  const skipped: NonNullable<ImportResult["skipped"]> = [];
  const valid: { line: number; data: z.infer<typeof importEmployeeSchema> }[] =
    [];
  const seen = new Set<string>();

  list.data.forEach((raw, i) => {
    const line = Number(raw.line) || i + 2;
    const parsed = importEmployeeSchema.safeParse(raw);
    const who = raw.fullName || raw.email || "(no name)";
    if (!parsed.success)
      return skipped.push({
        line,
        who,
        reason: parsed.error.issues[0].message,
      });
    if (seen.has(parsed.data.email))
      return skipped.push({
        line,
        who,
        reason: "This email appears twice in the file",
      });
    seen.add(parsed.data.email);
    valid.push({ line, data: parsed.data });
  });

  if (valid.length) {
    const { data: existing, error } = await supabase
      .from("employees")
      .select("email")
      .in(
        "email",
        valid.map((v) => v.data.email),
      );
    if (error) return { error: error.message };
    const taken = new Set(existing.map((e) => e.email));
    for (let i = valid.length - 1; i >= 0; i--) {
      if (taken.has(valid[i].data.email)) {
        skipped.push({
          line: valid[i].line,
          who: valid[i].data.fullName,
          reason: "Already in your team",
        });
        valid.splice(i, 1);
      }
    }
  }

  if (!valid.length)
    return { added: 0, skipped: skipped.sort((a, b) => a.line - b.line) };

  // Teams must already exist (added on the Team page): no new teams from a typo in the file.
  const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
  const { data: teams, error: teamsError } =
    await supabase.rpc("team_overview");
  if (teamsError) return { error: teamsError.message };
  const teamByName = new Map(
    (
      teams as { team_id: string; name: string; manager_id: string | null }[]
    ).map((t) => [key(t.name), t]),
  );
  const managerTaken = new Set<string>();
  teamByName.forEach((t) => t.manager_id && managerTaken.add(t.team_id));

  const teamIds = new Map<number, string | null>();
  for (let i = 0; i < valid.length; i++) {
    const { line, data: e } = valid[i];
    const team =
      e.teamName && e.role !== "hr"
        ? teamByName.get(key(e.teamName))
        : undefined;
    let reason: string | null = null;
    if (e.teamName && e.role !== "hr" && !team)
      reason = `Team “${e.teamName}” doesn’t exist. Add it on the Team page first.`;
    else if (e.role === "manager" && team && managerTaken.has(team.team_id))
      reason = `${team.name} already has a manager`;
    if (reason) {
      skipped.push({ line, who: e.fullName, reason });
      valid.splice(i--, 1);
      continue;
    }
    if (e.role === "manager" && team) managerTaken.add(team.team_id);
    teamIds.set(line, team?.team_id ?? null);
  }
  if (!valid.length)
    return { added: 0, skipped: skipped.sort((a, b) => a.line - b.line) };

  // The file's start date when given, otherwise the day they're added.
  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
  const { data: added, error } = await supabase
    .from("employees")
    .insert(
      valid.map(({ line, data: e }) => ({
        company_id: me.company.id,
        full_name: e.fullName,
        email: e.email,
        phone: e.phone ?? null,
        job_title: e.jobTitle ?? null,
        role: e.role,
        team_id: teamIds.get(line) ?? null,
        contract_hours_per_week: e.contractHours,
        annual_leave_days: e.annualLeaveDays ?? null,
        start_date: e.startDate ?? today,
      })),
    )
    .select("id, email");
  if (error) return { error: error.message };

  const notEmailed = emailIsConfigured()
    ? await emailInvites(me, added)
    : undefined;

  revalidatePath("/team");
  return {
    added: valid.length,
    notEmailed,
    skipped: skipped.sort((a, b) => a.line - b.line),
  };
}
