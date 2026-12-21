import { z } from "zod";
import type { BadgeTone } from "@/components/badge";

export type Role = "owner" | "hr" | "manager" | "employee";
export type Status = "invited" | "active" | "inactive";

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  hr: "HR",
  manager: "Manager",
  employee: "Employee",
};

// Owner and HR are company-wide (never in a team). Where a team name is shown,
// they get their role instead of an empty space or "No team".
export const COMPANY_WIDE: Role[] = ["owner", "hr"];
export function teamOrRole(
  team: string | null | undefined,
  role: Role | null | undefined,
): string | null {
  if (team) return team;
  if (role === "owner") return "Owner";
  if (role === "hr") return "HR";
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
export const ASSIGNABLE_ROLES = [
  { value: "employee", label: "Employee" },
  { value: "manager", label: "Manager" },
  { value: "hr", label: "HR" },
] as const;

export const STATUS_BADGE: Record<Status, { label: string; tone: BadgeTone }> =
  {
    invited: { label: "Invited", tone: "amber" },
    active: { label: "Active", tone: "leaf" },
    inactive: { label: "Inactive", tone: "neutral" },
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

// "" from an empty input becomes undefined, so optional fields stay optional.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    schema.optional(),
  );

const employeeFields = z.object({
  fullName: z.string().trim().min(2, "Enter the person's full name").max(100),
  email: z.email("Enter a valid email").transform((e) => e.toLowerCase()),
  phone: optional(z.string().trim().max(30, "Phone number is too long")),
  jobTitle: optional(z.string().trim().max(60, "Job title is too long")),
  role: z.enum(
    ["employee", "manager", "hr"],
    "Role must be Employee, Manager or HR",
  ),
  teamId: optional(z.uuid("Choose a team from the list")), // the person form: a team picked from the list
  teamName: optional(z.string().trim().max(100, "Team name is too long")), // the Excel import: a team's name
  contractHours: z.coerce
    .number("Enter weekly hours")
    .min(0, "Hours can't be negative")
    .max(80, "Maximum is 80 hours")
    .multipleOf(0.5, "Use whole or half hours"),
  annualLeaveDays: optional(
    z.coerce
      .number("Enter a number of days")
      .int("Use whole days")
      .min(0, "Holiday days can't be negative")
      .max(60, "Maximum is 60 days"),
  ),
  startDate: optional(z.iso.date("Enter a valid date")), // only from the Excel import
});

// Employees and managers always belong to a team. HR is company-wide.
const hasTeam = (e: { role: string; teamId?: string; teamName?: string }) =>
  e.role === "hr" || Boolean(e.teamId ?? e.teamName);

// The person form (the same for Add and Edit). Hours per week, holiday days and
// the start date aren't typed there: the server sets them (hours from the shift).
export const employeeSchema = employeeFields
  .omit({ contractHours: true, annualLeaveDays: true, startDate: true })
  .refine(hasTeam, {
    message: "Choose a team",
    path: ["teamId"],
  });

// The Excel import: the team is given by name, and must already exist.
export const importEmployeeSchema = employeeFields.refine(hasTeam, {
  message: "Choose a team (add it on the Team page first)",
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
