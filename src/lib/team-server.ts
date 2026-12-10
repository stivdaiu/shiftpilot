import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Employee } from "@/lib/team";

const COLUMNS =
  "id, full_name, email, phone, job_title, role, status, contract_hours_per_week, annual_leave_days, start_date, invite_expires_at, user_id, team:teams (name)";

type Row = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  job_title: string | null;
  role: Employee["role"];
  status: Employee["status"];
  contract_hours_per_week: number;
  annual_leave_days: number | null;
  start_date: string | null;
  invite_expires_at: string | null;
  user_id: string | null;
  team: { name: string } | null;
};

function toEmployee(r: Row): Employee {
  return {
    id: r.id,
    fullName: r.full_name,
    email: r.email,
    phone: r.phone,
    jobTitle: r.job_title,
    role: r.role,
    status: r.status,
    teamName: r.team?.name ?? null,
    contractHours: Number(r.contract_hours_per_week),
    annualLeaveDays: r.annual_leave_days,
    startDate: r.start_date,
    inviteExpiresAt: r.invite_expires_at,
    hasLogin: r.user_id !== null,
  };
}

// Everyone the logged-in user may see. RLS decides: owner/HR see all, managers their team.
export async function listEmployees(): Promise<Employee[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .select(COLUMNS)
    .order("full_name");
  if (error) throw new Error(error.message);
  return (data as unknown as Row[]).map(toEmployee);
}

export async function getEmployee(id: string): Promise<Employee | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toEmployee(data as unknown as Row) : null;
}

export async function listTeamNames(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teams")
    .select("name")
    .order("name");
  if (error) throw new Error(error.message);
  return data.map((t) => t.name);
}

// How many people are in the company (used by the dashboard checklist).
export async function countEmployees(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("employees")
    .select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export type TeamMember = {
  id: string;
  fullName: string;
  jobTitle: string | null;
  role: Employee["role"];
  teamName: string | null;
  isMe: boolean;
  offToday: boolean;
};

// For employees: the people in their own team, with only what a colleague may see.
export async function listMyTeam(): Promise<TeamMember[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_team_members");
  if (error) throw new Error(error.message);
  return (
    data as {
      id: string;
      full_name: string;
      job_title: string | null;
      role: Employee["role"];
      team_name: string | null;
      is_me: boolean;
      off_today: boolean;
    }[]
  ).map((m) => ({
    id: m.id,
    fullName: m.full_name,
    jobTitle: m.job_title,
    role: m.role,
    teamName: m.team_name,
    isMe: m.is_me,
    offToday: m.off_today,
  }));
}
