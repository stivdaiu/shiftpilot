"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import { employeeSchema } from "@/lib/team";

export type ImportResult = {
  error?: string;
  added?: number;
  skipped?: { line: number; who: string; reason: string }[];
};

const MAX_ROWS = 500;

// Adds many people at once. Every row is checked again here: the browser preview can't be trusted.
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
  const valid: { line: number; data: z.infer<typeof employeeSchema> }[] = [];
  const seen = new Set<string>();

  list.data.forEach((raw, i) => {
    const line = i + 2; // line 1 is the header row
    const parsed = employeeSchema.safeParse(raw);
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

  // Skip people who are already in the team.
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

  // Create any new teams once, then map team names to ids.
  const teamNames = [
    ...new Set(
      valid.map((v) => v.data.teamName).filter((t): t is string => !!t),
    ),
  ];
  const teamIds = new Map<string, string>();
  if (teamNames.length) {
    const { data: teams, error } = await supabase
      .from("teams")
      .select("id, name")
      .in("name", teamNames);
    if (error) return { error: error.message };
    teams.forEach((t) => teamIds.set(t.name, t.id));
    const newTeams = teamNames.filter((n) => !teamIds.has(n));
    if (newTeams.length) {
      const { data: created, error: createError } = await supabase
        .from("teams")
        .insert(newTeams.map((name) => ({ company_id: me.company.id, name })))
        .select("id, name");
      if (createError) return { error: createError.message };
      created.forEach((t) => teamIds.set(t.name, t.id));
    }
  }

  // One insert for everyone: either all valid rows are added, or none.
  const { error } = await supabase.from("employees").insert(
    valid.map(({ data: e }) => ({
      company_id: me.company.id,
      full_name: e.fullName,
      email: e.email,
      phone: e.phone ?? null,
      job_title: e.jobTitle ?? null,
      role: e.role,
      team_id: e.teamName ? teamIds.get(e.teamName) : null,
      contract_hours_per_week: e.contractHours,
      annual_leave_days: e.annualLeaveDays ?? null,
      start_date: e.startDate ?? null,
    })),
  );
  if (error) return { error: error.message };

  revalidatePath("/team");
  return {
    added: valid.length,
    skipped: skipped.sort((a, b) => a.line - b.line),
  };
}
