"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { saveEmployee } from "./actions";
import {
  ASSIGNABLE_ROLES,
  type Employee,
  type Role,
  type TeamInfo,
} from "@/lib/team";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { Select } from "@/components/select";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

type Props = {
  employee?: Employee;
  teams: TeamInfo[];
  companyLeaveDays: number;
  canEdit: boolean;
};

export function EmployeeForm({
  employee,
  teams,
  companyLeaveDays,
  canEdit,
}: Props) {
  const [state, formAction] = useActionState<FormState, FormData>(
    saveEmployee,
    {},
  );
  const isOwner = employee?.role === "owner";
  // The team field depends on the role: owner/HR are company-wide, a manager must pick a team.
  const [role, setRole] = useState<Role>(employee?.role ?? "employee");

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {employee && <input type="hidden" name="id" value={employee.id} />}
      <fieldset disabled={!canEdit || isOwner} className="flex flex-col gap-6">
        <div className="grid gap-6 sm:grid-cols-2">
          <Field
            label="Full name"
            name="fullName"
            defaultValue={employee?.fullName}
            autoComplete="off"
            required
          />
          <Field
            label="Email"
            name="email"
            type="email"
            defaultValue={employee?.email}
            readOnly={employee?.hasLogin}
            hint={
              employee?.hasLogin
                ? "This is their login, so it can't change."
                : "They'll use it to join."
            }
            required
          />
          <Field
            label="Phone"
            name="phone"
            type="tel"
            defaultValue={employee?.phone ?? ""}
          />
          <Field
            label="Job title"
            name="jobTitle"
            placeholder="Waiter, cook, cashier…"
            defaultValue={employee?.jobTitle ?? ""}
          />
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          {isOwner ? (
            <Field label="Role" value="Owner" readOnly />
          ) : (
            <Select
              label="Role"
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              hint="Managers also approve their team. HR manages everyone except the owner."
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          )}
          <TeamField role={role} teams={teams} employee={employee} />
        </div>

        <div className="grid gap-6 sm:grid-cols-3">
          <Field
            label="Hours per week"
            name="contractHours"
            type="number"
            min={0}
            max={80}
            step={0.5}
            defaultValue={employee?.contractHours ?? 40}
            required
          />
          <Field
            label="Holiday days per year"
            name="annualLeaveDays"
            type="number"
            min={0}
            max={60}
            defaultValue={employee?.annualLeaveDays ?? ""}
            placeholder={String(companyLeaveDays)}
            hint={`Leave empty to use the company default (${companyLeaveDays}).`}
          />
          <Field
            label="Start date"
            name="startDate"
            type="date"
            defaultValue={employee?.startDate ?? ""}
          />
        </div>
      </fieldset>

      <FormMessage error={state.error} message={state.message} />
      {canEdit && !isOwner && (
        <div className="sm:max-w-56">
          <SubmitButton pendingText="Saving…">
            {employee ? "Save changes" : "Add and create invite"}
          </SubmitButton>
        </div>
      )}
    </form>
  );
}

// Owner/HR: company-wide. Manager: must pick a team (one manager per team). Employee: a team, or none.
function TeamField({
  role,
  teams,
  employee,
}: {
  role: Role;
  teams: TeamInfo[];
  employee?: Employee;
}) {
  if (role === "owner" || role === "hr") {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">Team</span>
        <p className="flex h-11 items-center rounded-md border border-dashed border-line px-3 text-sm text-muted">
          Company-wide: {role === "owner" ? "the owner" : "HR"} sees every team
        </p>
      </div>
    );
  }

  if (teams.length === 0) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">Team</span>
        <p className="text-sm text-muted">
          No teams yet.{" "}
          <Link
            href="/team#teams"
            className="font-semibold text-ink underline underline-offset-2"
          >
            Add a team
          </Link>
          {role === "manager"
            ? " first: a manager needs one."
            : " if you want to group people (optional)."}
        </p>
      </div>
    );
  }

  const isManager = role === "manager";
  return (
    <Select
      label={isManager ? "Team they manage" : "Team"}
      name="teamId"
      defaultValue={employee?.teamId ?? ""}
      required={isManager}
      hint={isManager ? "Each team has one manager." : undefined}
    >
      <option value="">{isManager ? "Choose a team" : "No team"}</option>
      {teams.map((t) => {
        const taken =
          isManager && t.managerId !== null && t.managerId !== employee?.id;
        return (
          <option key={t.id} value={t.id} disabled={taken}>
            {t.name}
            {taken ? ` (manager: ${t.managerName})` : ""}
          </option>
        );
      })}
    </Select>
  );
}
