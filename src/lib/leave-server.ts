import "server-only";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import type {
  LeaveTypeDetails,
  TeamBalance,
  ApprovalItem,
  Balance,
  DecidedItem,
  Holiday,
  LeaveRequest,
  LeaveType,
} from "@/lib/leave";
import type { CalendarPerson } from "@/lib/calendar";
import type { Role } from "@/lib/team";
// Holiday balance for the logged-in user (or someone they may see).
export async function getBalance(
  employeeId: string | null = null,
  year: number | null = null,
): Promise<Balance> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("leave_balance", { target: employeeId, for_year: year })
    .single();
  if (error) throw new Error(error.message);
  return data as Balance;
}

export async function listLeaveTypes(): Promise<LeaveType[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_types")
    .select("id, name, uses_balance")
    .eq("is_active", true)
    .order("sort_order");
  if (error) throw new Error(error.message);
  return data.map((t) => ({
    id: t.id,
    name: t.name,
    usesBalance: t.uses_balance,
  }));
}

// All leave types (hidden too), for the leave types screen. Owner/HR see every request in the
// company (RLS), so the "used this year" counts are company-wide.
export async function listAllLeaveTypes(
  year: number,
): Promise<LeaveTypeDetails[]> {
  const supabase = await createClient();
  const [types, used] = await Promise.all([
    supabase
      .from("leave_types")
      .select("id, name, uses_balance, ai_decides, is_active, sort_order")
      .eq("is_system", false) // the owner's built-in "day off" type isn't edited here
      .order("sort_order")
      .order("name"),
    supabase
      .from("leave_requests")
      .select("leave_type_id")
      .in("status", ["pending", "approved"])
      .gte("start_date", `${year}-01-01`)
      .lte("start_date", `${year}-12-31`),
  ]);
  if (types.error) throw new Error(types.error.message);
  const counts = new Map<string, number>();
  for (const r of used.data ?? [])
    counts.set(r.leave_type_id, (counts.get(r.leave_type_id) ?? 0) + 1);
  return types.data.map((t) => ({
    id: t.id,
    name: t.name,
    usesBalance: t.uses_balance,
    aiDecides: t.ai_decides,
    isActive: t.is_active,
    sortOrder: t.sort_order,
    requestsThisYear: counts.get(t.id) ?? 0,
  }));
}

// The person's full yearly days and start date, to explain a smaller first-year balance.
export async function getYearlyAllowance(
  employeeId: string,
): Promise<{ fullDays: number; startDate: string | null } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("employees")
    .select(
      "annual_leave_days, start_date, company:companies (annual_leave_days)",
    )
    .eq("id", employeeId)
    .maybeSingle();
  if (!data) return null;
  const company = data.company as unknown as {
    annual_leave_days: number;
  } | null;
  return {
    fullDays: data.annual_leave_days ?? company?.annual_leave_days ?? 20,
    startDate: data.start_date,
  };
}

// Days left for each person the user may see (the "Team" tab). The owner isn't listed:
// the owner has no holiday balance.
export async function getTeamBalances(year: number): Promise<TeamBalance[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("team_balances", {
    for_year: year,
  });
  if (error) throw new Error(error.message);
  return (
    data as {
      employee_id: string;
      full_name: string;
      team_name: string | null;
      role: Role;
      entitlement: number;
      used: number;
      pending: number;
      remaining: number;
    }[]
  ).map((b) => ({
    id: b.employee_id,
    name: b.full_name,
    team: b.team_name,
    role: b.role,
    entitlement: b.entitlement,
    used: b.used,
    pending: b.pending,
    remaining: b.remaining,
  }));
}
type RequestRow = {
  id: string;
  start_date: string;
  end_date: string;
  days: number;
  note: string | null;
  status: LeaveRequest["status"];
  decision_note: string | null;
  decided_by_ai: boolean;
  review_requested_at: string | null;
  created_at: string;
  type: { name: string; uses_balance: boolean } | null;
};

// A leave type's name to show. The owner's built-in type has a fixed English name in the
// database, so it's shown in the user's language; the others are the company's own names.
async function typeNamer() {
  const t = await getTranslations("defaults");
  return {
    type: (name: string | null | undefined) =>
      !name ? t("leave") : name === "Owner’s day off" ? t("ownerDayOff") : name,
    someone: t("someone"),
  };
}

// The logged-in user's own requests, newest dates first.
export async function listMyRequests(
  employeeId: string,
): Promise<LeaveRequest[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .select(
      "id, start_date, end_date, days, note, status, decision_note, decided_by_ai, review_requested_at, created_at, type:leave_types (name, uses_balance)",
    )
    .eq("employee_id", employeeId)
    .order("start_date", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  const names = await typeNamer();
  return (data as unknown as RequestRow[]).map((r) => ({
    id: r.id,
    typeName: names.type(r.type?.name),
    usesBalance: r.type?.uses_balance ?? false,
    startDate: r.start_date,
    endDate: r.end_date,
    days: r.days,
    note: r.note,
    status: r.status,
    decisionNote: r.decision_note,
    decidedByAi: r.decided_by_ai,
    reviewRequested: r.review_requested_at !== null,
    createdAt: r.created_at,
  }));
}

// Next public holidays from `fromDay` (YYYY-MM-DD).
export async function listUpcomingHolidays(
  fromDay: string,
  limit = 5,
): Promise<Holiday[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_holidays")
    .select("day, name")
    .gte("day", fromDay)
    .order("day")
    .limit(limit);
  if (error) throw new Error(error.message);
  return data;
}

type ApprovalRow = {
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  days: number;
  note: string | null;
  status: LeaveRequest["status"];
  created_at: string;
  decision_note: string | null;
  decided_by_ai: boolean;
  ai_status: "approved" | "rejected" | "escalated" | null;
  ai_reason: string | null;
  review_requested_at: string | null;
  review_comment: string | null;
  type: { name: string; uses_balance: boolean } | null;
  employee: {
    full_name: string;
    role: Role;
    team_id: string | null;
    team: { name: string } | null;
  } | null;
};

// leave_requests points to employees twice (the person, and who decided), so we name the link to use.
const APPROVAL_COLUMNS =
  "id, employee_id, start_date, end_date, days, note, status, created_at, decision_note, decided_by_ai, ai_status, ai_reason, review_requested_at, review_comment, type:leave_types (name, uses_balance), employee:employees!leave_requests_employee_id_company_id_fkey (full_name, role, team_id, team:teams (name))";
// Requests the logged-in manager/HR/owner can decide on. RLS limits managers to their team.
// Their own requests are left out: nobody approves their own.
export async function listApprovals(
  myEmployeeId: string,
): Promise<ApprovalItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .select(APPROVAL_COLUMNS)
    .eq("status", "pending")
    .neq("employee_id", myEmployeeId)
    .order("start_date");
  if (error) throw new Error(error.message);
  const pending = data as unknown as ApprovalRow[];
  if (pending.length === 0) return [];

  // Everyone else who is off (or asked to be off) in the same period.
  const from = pending.reduce(
    (m, r) => (r.start_date < m ? r.start_date : m),
    pending[0].start_date,
  );
  const to = pending.reduce(
    (m, r) => (r.end_date > m ? r.end_date : m),
    pending[0].end_date,
  );
  const [{ data: others, error: e2 }, { data: people, error: e3 }] =
    await Promise.all([
      supabase
        .from("leave_requests")
        .select(APPROVAL_COLUMNS)
        .in("status", ["pending", "approved"])
        .lte("start_date", to)
        .gte("end_date", from),
      supabase.from("employees").select("team_id").eq("status", "active"),
    ]);
  if (e2) throw new Error(e2.message);
  if (e3) throw new Error(e3.message);
  const overlapping = others as unknown as ApprovalRow[];

  const teamSize = new Map<string, number>();
  for (const p of people)
    if (p.team_id) teamSize.set(p.team_id, (teamSize.get(p.team_id) ?? 0) + 1);

  // Holiday days left for each person/year (pending requests are already counted in it).
  const balanceKeys = [
    ...new Set(
      pending
        .filter((r) => r.type?.uses_balance)
        .map((r) => `${r.employee_id}|${r.start_date.slice(0, 4)}`),
    ),
  ];
  const balances = new Map(
    await Promise.all(
      balanceKeys.map(async (key) => {
        const [id, year] = key.split("|");
        return [key, (await getBalance(id, Number(year))).remaining] as const;
      }),
    ),
  );

  const names = await typeNamer();
  return pending.map((r) => {
    const teamId = r.employee?.team_id ?? null;
    return {
      id: r.id,
      employeeName: r.employee?.full_name ?? names.someone,
      teamName: r.employee?.team?.name ?? null,
      employeeRole: r.employee?.role ?? null,
      teamSize: teamId ? (teamSize.get(teamId) ?? 0) : 0,
      typeName: names.type(r.type?.name),
      usesBalance: r.type?.uses_balance ?? false,
      startDate: r.start_date,
      endDate: r.end_date,
      days: r.days,
      note: r.note,
      createdAt: r.created_at,
      daysLeftAfter: r.type?.uses_balance
        ? (balances.get(`${r.employee_id}|${r.start_date.slice(0, 4)}`) ?? null)
        : null,
      aiNote: r.ai_status === "escalated" ? r.ai_reason : null,
      review: r.review_requested_at
        ? { aiReason: r.ai_reason, comment: r.review_comment }
        : null,
      overlaps: teamId
        ? overlapping
            .filter(
              (o) =>
                o.employee_id !== r.employee_id &&
                o.employee?.team_id === teamId &&
                o.start_date <= r.end_date &&
                o.end_date >= r.start_date,
            )
            .map((o) => ({
              name: o.employee?.full_name ?? names.someone,
              startDate: o.start_date,
              endDate: o.end_date,
              status: o.status,
            }))
        : [],
    };
  });
}

// The last decisions the logged-in user can see (for the "Recently decided" list).
export async function listRecentlyDecided(
  myEmployeeId: string,
  limit = 12,
): Promise<DecidedItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_requests")
    .select(APPROVAL_COLUMNS)
    .in("status", ["approved", "rejected"])
    .neq("employee_id", myEmployeeId)
    .not("decided_at", "is", null)
    .order("decided_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const names = await typeNamer();
  return (data as unknown as ApprovalRow[]).map((r) => ({
    id: r.id,
    employeeName: r.employee?.full_name ?? names.someone,
    startDate: r.start_date,
    endDate: r.end_date,
    days: r.days,
    status: r.status,
    decisionNote: r.decision_note,
    decidedByAi: r.decided_by_ai,
    aiStatus: r.ai_status,
  }));
}

// How many requests are waiting for the logged-in approver (for the badge on Time off).
export async function countPendingApprovals(
  myEmployeeId: string,
): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("leave_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    .neq("employee_id", myEmployeeId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

type CalendarRow = {
  employee_id: string;
  full_name: string;
  team_name: string | null;
  role: Role;
  request_id: string | null;
  start_date: string | null;
  end_date: string | null;
  status: LeaveRequest["status"] | null;
  leave_type: string | null;
};

// Who is off between two dates. The database decides what each role may see.
export async function getTeamCalendar(
  from: string,
  to: string,
): Promise<CalendarPerson[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("team_calendar", {
    from_day: from,
    to_day: to,
  });
  if (error) throw new Error(error.message);
  const names = await typeNamer();

  const people = new Map<string, CalendarPerson>();
  for (const r of data as CalendarRow[]) {
    const person = people.get(r.employee_id) ?? {
      id: r.employee_id,
      name: r.full_name,
      team: r.team_name,
      role: r.role,
      leaves: [],
    };
    if (r.request_id && r.start_date && r.end_date && r.status) {
      person.leaves.push({
        id: r.request_id,
        startDate: r.start_date,
        endDate: r.end_date,
        status: r.status,
        type: r.leave_type && names.type(r.leave_type), // null = not shown to this person
      });
    }
    people.set(r.employee_id, person);
  }
  return [...people.values()];
}

export async function listHolidaysBetween(
  from: string,
  to: string,
): Promise<Holiday[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_holidays")
    .select("day, name")
    .gte("day", from)
    .lte("day", to)
    .order("day");
  if (error) throw new Error(error.message);
  return data;
}

export async function listHolidaysWithId(
  year: number,
): Promise<(Holiday & { id: string })[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_holidays")
    .select("id, day, name")
    .gte("day", `${year}-01-01`)
    .lte("day", `${year}-12-31`)
    .order("day");
  if (error) throw new Error(error.message);
  return data;
}
