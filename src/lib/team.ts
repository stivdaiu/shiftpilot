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

export const employeeSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the person's full name").max(100),
  email: z.email("Enter a valid email").transform((e) => e.toLowerCase()),
  phone: optional(z.string().trim().max(30, "Phone number is too long")),
  jobTitle: optional(z.string().trim().max(60, "Job title is too long")),
  role: z.enum(
    ["employee", "manager", "hr"],
    "Role must be Employee, Manager or HR",
  ),
  teamName: optional(z.string().trim().max(100, "Team name is too long")),
  contractHours: z.coerce
    .number("Enter weekly hours")
    .min(0, "Hours can't be negative")
    .max(80, "Maximum is 80 hours")
    .multipleOf(0.5, "Use whole or half hours"),
  annualLeaveDays: optional(
    z.coerce
      .number()
      .int("Use whole days")
      .min(0)
      .max(60, "Maximum is 60 days"),
  ),
  startDate: optional(z.iso.date("Enter a valid date")),
});

export function readEmployeeForm(formData: FormData) {
  const get = (k: string) => formData.get(k) ?? undefined;
  return {
    fullName: get("fullName"),
    email: get("email"),
    phone: get("phone"),
    jobTitle: get("jobTitle"),
    role: get("role"),
    teamName: get("teamName"),
    contractHours: get("contractHours"),
    annualLeaveDays: get("annualLeaveDays"),
    startDate: get("startDate"),
  };
}
