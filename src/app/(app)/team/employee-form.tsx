"use client";

import { useActionState } from "react";
import { saveEmployee } from "./actions";
import { ASSIGNABLE_ROLES, type Employee } from "@/lib/team";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { Select } from "@/components/select";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";

type Props = {
  employee?: Employee; // missing = adding a new person
  teamNames: string[];
  companyLeaveDays: number;
  canEdit: boolean;
};

// Add or edit a person. The same form is used for both.
export function EmployeeForm({
  employee,
  teamNames,
  companyLeaveDays,
  canEdit,
}: Props) {
  const [state, formAction] = useActionState<FormState, FormData>(
    saveEmployee,
    {},
  );
  const isOwner = employee?.role === "owner";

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
            label="Phone (optional)"
            name="phone"
            type="tel"
            defaultValue={employee?.phone ?? ""}
          />
          <Field
            label="Job title (optional)"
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
              defaultValue={employee?.role ?? "employee"}
              hint="Managers also approve their team. HR manages everyone except the owner."
            >
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          )}
          <div>
            <Field
              label="Team (optional)"
              name="teamName"
              list="team-names"
              placeholder="Kitchen, Bar, Floor…"
              defaultValue={employee?.teamName ?? ""}
              hint="Pick one or type a new team."
            />
            <datalist id="team-names">
              {teamNames.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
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
            label="Start date (optional)"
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
