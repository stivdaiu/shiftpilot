import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import { emailIsConfigured } from "@/lib/email/send";
import { getEmployee, listTeams } from "@/lib/team-server";
import { STATUS_TONE } from "@/lib/team";
import { getRegularWeek, listTemplates } from "@/lib/schedule-server";
import { summarizeRegular } from "@/lib/schedule";
import { todayIn } from "@/lib/dates";
import { Badge } from "@/components/badge";
import { FormMessage } from "@/components/form-message";
import { EmployeeForm } from "../employee-form";
import { InvitePanel } from "./invite-panel";
import { StatusPanel } from "./status-panel";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    added?: string;
    invite?: string; // "sent" or "failed"; missing when emails aren't set up
    shiftError?: string;
  }>;
};

export default async function EmployeePage({ params, searchParams }: Props) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");

  const { id } = await params;
  const { added, invite, shiftError } = await searchParams;
  const employee = await getEmployee(id); // RLS: null if they may not see this person
  if (!employee) notFound();

  // Owner and HR aren't scheduled, so they have no regular week.
  const scheduled = employee.role !== "owner" && employee.role !== "hr";
  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
  const [teams, templates, regularWeek] = await Promise.all([
    listTeams(),
    listTemplates(),
    scheduled ? getRegularWeek(employee.id, today) : null,
  ]);
  const canManage =
    (me.role === "owner" || me.role === "hr") &&
    !(me.role === "hr" && employee.role === "owner");
  const isMe = employee.id === me.id;
  const [t, tc] = await Promise.all([
    getTranslations("team"),
    getTranslations("common"),
  ]);
  const firstName = employee.fullName.split(" ")[0];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8 lg:px-10 lg:py-12">
      <div>
        <Link
          href="/team"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> {t("page.title")}
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="type-display text-3xl">{employee.fullName}</h1>
          <Badge tone={STATUS_TONE[employee.status]}>
            {t(`status.${employee.status}`)}
          </Badge>
        </div>
        <p className="mt-1 text-muted">
          {employee.teamName
            ? t("person.roleInTeam", {
                role: tc(`roles.${employee.role}`),
                team: employee.teamName,
              })
            : tc(`roles.${employee.role}`)}
        </p>
      </div>

      {added && (
        <FormMessage
          message={
            invite === "sent"
              ? t("person.addedEmailed", {
                  name: firstName,
                  email: employee.email,
                })
              : t("person.added", { name: firstName })
          }
        />
      )}

      {added && invite === "failed" && (
        <FormMessage notice={t("invite.emailFailed")} />
      )}

      {shiftError && (
        <FormMessage
          notice={t("actions.shiftNotSaved", { reason: shiftError })}
        />
      )}

      {canManage && employee.status === "invited" && (
        <InvitePanel
          employeeId={employee.id}
          firstName={firstName}
          companyName={me.company.name}
          expiresAt={employee.inviteExpiresAt}
          canEmail={emailIsConfigured()}
        />
      )}

      <section className="rounded-xl border border-line bg-surface p-5 sm:p-8">
        <EmployeeForm
          employee={employee}
          teams={teams}
          canEdit={canManage}
          templates={templates}
          regular={regularWeek ? summarizeRegular(regularWeek) : undefined}
        />
      </section>

      {canManage && !isMe && employee.role !== "owner" && (
        <StatusPanel employee={employee} />
      )}
    </div>
  );
}
