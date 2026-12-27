import { z } from "zod";
import type { BadgeTone } from "@/components/badge";

export type Role = "owner" | "hr" | "manager" | "employee";
export type Status = "invited" | "active" | "inactive";

// The roles' names are in the messages: common.roles.<role>.

// Owner and HR are company-wide (never in a team). Where a team name is shown,
// they get their role instead of an empty space or "No team".
// `roleName` gives a role's name in the user's language.
export const COMPANY_WIDE: Role[] = ["owner", "hr"];
export function teamOrRole(
  team: string | null | undefined,
  role: Role | null | undefined,
  roleName: (role: "owner" | "hr") => string,
): string | null {
  if (team) return team;
  if (role === "owner" || role === "hr") return roleName(role);
  return null;
}

// A team with its manager and size (Team page, and the team dropdown in the person form).
export type TeamInfo = {
  id: string;
  name: string;
  managerId: string | null;
  managerName: string | null;
  members: number;
};

// Roles HR can give. "Owner" is not offered: there's one owner, who created the company.
export const ASSIGNABLE_ROLES = ["employee", "manager", "hr"] as const;

// The names are in the messages: team.status.<status>.
export const STATUS_TONE: Record<Status, BadgeTone> = {
  invited: "amber",
  active: "leaf",
  inactive: "neutral",
};

export type Employee = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  jobTitle: string | null;
  role: Role;
  status: Status;
  teamId: string | null;
  teamName: string | null;
  contractHours: number;
  annualLeaveDays: number | null; // null = company default
  startDate: string | null;
  inviteExpiresAt: string | null;
  hasLogin: boolean;
};

// The messages below are keys of "errors" in messages/*.json, shown in the user's language.

// "" from an empty input becomes undefined, so optional fields stay optional.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    schema.optional(),
  );

const employeeFields = z.object({
  fullName: z.string().trim().min(2, "fullName").max(100),
  email: z.email("email").transform((e) => e.toLowerCase()),
  phone: optional(z.string().trim().max(30, "phoneLong")),
  jobTitle: optional(z.string().trim().max(60, "jobTitleLong")),
  role: z.enum(["employee", "manager", "hr"], "role"),
  teamId: optional(z.uuid("teamFromList")), // the person form: a team picked from the list
  teamName: optional(z.string().trim().max(100, "teamNameLong")), // the Excel import: a team's name
  contractHours: z.coerce
    .number("hoursRequired")
    .min(0, "hoursNegative")
    .max(80, "hours80")
    .multipleOf(0.5, "halfHours"),
  annualLeaveDays: optional(
    z.coerce
      .number("daysRequired")
      .int("wholeDays")
      .min(0, "notNegative")
      .max(60, "days60"),
  ),
  startDate: optional(z.iso.date("date")), // only from the Excel import
});

// Employees and managers always belong to a team. HR is company-wide.
const hasTeam = (e: { role: string; teamId?: string; teamName?: string }) =>
  e.role === "hr" || Boolean(e.teamId ?? e.teamName);

// The person form (the same for Add and Edit). Hours per week, holiday days and
// the start date aren't typed there: the server sets them (hours from the shift).
export const employeeSchema = employeeFields
  .omit({ contractHours: true, annualLeaveDays: true, startDate: true })
  .refine(hasTeam, {
    message: "chooseTeam",
    path: ["teamId"],
  });

// The Excel import: the team is given by name, and must already exist.
export const importEmployeeSchema = employeeFields.refine(hasTeam, {
  message: "chooseTeamFirst",
  path: ["teamName"],
});

export function readEmployeeForm(formData: FormData) {
  const get = (k: string) => formData.get(k) ?? undefined;
  return {
    fullName: get("fullName"),
    email: get("email"),
    phone: get("phone"),
    jobTitle: get("jobTitle"),
    role: get("role"),
    teamId: get("teamId"),
  };
}
