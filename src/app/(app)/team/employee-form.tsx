"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { saveEmployee } from "./actions";
import { createDefaultTemplates } from "@/app/(app)/schedule/actions";
import {
  ASSIGNABLE_ROLES,
  type Employee,
  type Role,
  type TeamInfo,
} from "@/lib/team";
import {
  formatHours,
  formatShift,
  shiftHours,
  WEEKDAYS,
  weeklyHours,
  type RegularSummary,
  type ShiftTemplate,
} from "@/lib/schedule";
import type { FormState } from "@/app/(auth)/actions";
import { buttonClasses } from "@/components/button";
import { Field } from "@/components/field";
import { Select } from "@/components/select";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";

type Props = {
  employee?: Employee;
  teams: TeamInfo[];
  canEdit: boolean;
  templates: ShiftTemplate[]; // the shift types in use
  regular?: RegularSummary; // the edited person's regular week today
};

export function EmployeeForm({
  employee,
  teams,
  canEdit,
  templates,
  regular,
}: Props) {
  const [state, formAction] = useActionState<FormState, FormData>(
    saveEmployee,
    {},
  );
  const isOwner = employee?.role === "owner";
  // The team field depends on the role: owner/HR are company-wide, a manager must pick a team.
  const [role, setRole] = useState<Role>(employee?.role ?? "employee");
  // Employees and managers need a team, so they can't be saved before one exists.
  const needsTeam =
    !isOwner && role !== "owner" && role !== "hr" && teams.length === 0;

  // The regular shift. Kept here, because the hours a week are worked out from it.
  const initialShift = regular ?? {
    // a new person: Monday to Friday
    templateId: "",
    days: [1, 2, 3, 4, 5],
    mixed: false,
  };
  const [templateId, setTemplateId] = useState(initialShift.templateId);
  const [days, setDays] = useState(initialShift.days);
  const scheduled = role !== "owner" && role !== "hr"; // owner and HR aren't scheduled
  const template = templates.find((t) => t.id === templateId);
  // A week with different shifts on some days (set in Schedule) keeps its saved
  // hours, until the shift or the days are changed here.
  const keepsMixed =
    initialShift.mixed &&
    templateId === initialShift.templateId &&
    [...days].sort().join() === initialShift.days.join();
  // "40h a week (8h × 5 days)". The server works it out again when saving.
  const weekLine =
    template && !keepsMixed && days.length > 0
      ? `${formatHours(weeklyHours(template, days.length))} a week (${formatHours(shiftHours(template.start, template.end))} × ${days.length} ${days.length === 1 ? "day" : "days"})`
      : undefined;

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

        {scheduled && (
          <ShiftFields
            templates={templates}
            templateId={templateId}
            days={days}
            onTemplate={setTemplateId}
            onDays={setDays}
            mixed={initialShift.mixed}
            isNew={!employee}
            weekLine={weekLine}
          />
        )}
      </fieldset>

      <FormMessage
        error={state.error}
        notice={state.notice}
        message={state.message}
      />
      {canEdit && !isOwner && (
        <div className="sm:max-w-56">
          <SubmitButton pendingText="Saving…" disabled={needsTeam}>
            {employee ? "Save changes" : "Add and create invite"}
          </SubmitButton>
        </div>
      )}
    </form>
  );
}

// The person's regular shift: one shift type on the chosen days, from today.
// Anything more detailed (other shifts on some days) is planned in Schedule.
function ShiftFields({
  templates,
  templateId,
  days,
  onTemplate,
  onDays,
  mixed,
  isNew,
  weekLine,
}: {
  templates: ShiftTemplate[];
  templateId: string;
  days: number[];
  onTemplate: (id: string) => void;
  onDays: (days: number[]) => void;
  mixed: boolean;
  isNew: boolean;
  weekLine?: string; // "40h a week (8h × 5 days)"
}) {
  const [adding, startAdding] = useTransition();
  const [addError, setAddError] = useState<string>();

  if (templates.length === 0) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">Shift</span>
        <p className="flex flex-wrap items-center gap-3 text-sm text-muted">
          No shift types yet.
          <button
            type="button"
            disabled={adding}
            onClick={() =>
              startAdding(async () => {
                const result = await createDefaultTemplates();
                setAddError(result.error);
              })
            }
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            {adding ? "Adding…" : "Add Morning, Evening, Night"}
          </button>
        </p>
        {addError && <FormMessage error={addError} />}
      </div>
    );
  }

  const toggle = (d: number) =>
    onDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);

  return (
    <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto]">
      <Select
        label="Shift"
        name="shiftTemplateId"
        value={templateId}
        onChange={(e) => onTemplate(e.target.value)}
        hint={
          mixed
            ? "Different shifts on some days. Change them in Schedule."
            : isNew
              ? "Their regular week, starting today."
              : "Changes apply from today."
        }
      >
        <option value="">No shift</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} {formatShift(t)}
          </option>
        ))}
      </Select>

      {templateId && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm font-semibold text-ink">Work days</legend>
          <div className="mt-1.5 flex gap-1">
            {WEEKDAYS.map((name, i) => {
              const d = i + 1;
              const on = days.includes(d);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => toggle(d)}
                  aria-pressed={on}
                  aria-label={name}
                  className={cn(
                    "flex size-11 items-center justify-center rounded-md border text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-amber",
                    on
                      ? "border-ink bg-ink text-surface"
                      : "border-line bg-surface text-muted hover:border-ink hover:text-ink",
                  )}
                >
                  {name.slice(0, 2)}
                </button>
              );
            })}
          </div>
          {weekLine && <p className="mt-1 text-sm text-muted">{weekLine}</p>}
          {days.map((d) => (
            <input key={d} type="hidden" name="workDays" value={d} />
          ))}
        </fieldset>
      )}
    </div>
  );
}

// Owner/HR: company-wide. Employees and managers must pick a team (one manager per team).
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
          <Link
            href="/team?tab=teams"
            className="font-semibold text-ink underline underline-offset-2"
          >
            Add a team first
          </Link>
          , then add people to it.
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
      required
      hint={isManager ? "Each team has one manager." : undefined}
    >
      <option value="" disabled>
        Choose a team
      </option>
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
