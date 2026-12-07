import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { getEmployee, listTeamNames } from "@/lib/team-server";
import { ROLE_LABELS, STATUS_BADGE } from "@/lib/team";
import { Badge } from "@/components/badge";
import { FormMessage } from "@/components/form-message";
import { EmployeeForm } from "../employee-form";
import { InvitePanel } from "./invite-panel";
import { StatusPanel } from "./status-panel";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ added?: string }>;
};

export default async function EmployeePage({ params, searchParams }: Props) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");

  const { id } = await params;
  const { added } = await searchParams;
  const employee = await getEmployee(id); // RLS: null if they may not see this person
  if (!employee) notFound();

  const [teamNames, settings] = await Promise.all([
    listTeamNames(),
    getCompanySettings(me.company.id),
  ]);
  const canManage =
    (me.role === "owner" || me.role === "hr") &&
    !(me.role === "hr" && employee.role === "owner");
  const isMe = employee.id === me.id;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 lg:px-10 lg:py-12">
      <div>
        <Link
          href="/team"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Team
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="type-display text-3xl">{employee.fullName}</h1>
          <Badge tone={STATUS_BADGE[employee.status].tone}>
            {STATUS_BADGE[employee.status].label}
          </Badge>
        </div>
        <p className="mt-1 text-muted">
          {ROLE_LABELS[employee.role]}
          {employee.teamName ? ` in ${employee.teamName}` : ""}
        </p>
      </div>

      {added && (
        <FormMessage
          message={`${employee.fullName.split(" ")[0]} was added. Now send them an invite link.`}
        />
      )}

      {canManage && employee.status === "invited" && (
        <InvitePanel
          employeeId={employee.id}
          firstName={employee.fullName.split(" ")[0]}
          companyName={me.company.name}
          expiresAt={employee.inviteExpiresAt}
        />
      )}

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-8">
        <EmployeeForm
          employee={employee}
          teamNames={teamNames}
          companyLeaveDays={settings.annualLeaveDays}
          canEdit={canManage}
        />
      </section>

      {canManage && !isMe && employee.role !== "owner" && (
        <StatusPanel employee={employee} />
      )}
    </div>
  );
}
