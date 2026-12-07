import Link from "next/link";
import { redirect } from "next/navigation";
import { FileSpreadsheet, UserPlus } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { listEmployees } from "@/lib/team-server";
import { buttonClasses } from "@/components/button";
import { TeamTable } from "./team-table";

export default async function TeamPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");

  if (me.role === "employee") {
    return (
      <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
        <h1 className="type-display text-3xl">Team</h1>
        <p className="mt-2 text-muted">
          Only owners, HR and managers can see the team list.
        </p>
      </div>
    );
  }

  const [employees, settings] = await Promise.all([
    listEmployees(),
    getCompanySettings(me.company.id),
  ]);
  const canManage = me.role === "owner" || me.role === "hr";
  const invited = employees.filter((e) => e.status === "invited").length;

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-display text-3xl">Team</h1>
          <p className="mt-2 text-muted">
            {employees.length} {employees.length === 1 ? "person" : "people"}
            {invited > 0 && `, ${invited} still to join`}
            {me.role === "manager" && ". You see yourself and your team."}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/team/import"
              className={buttonClasses({ variant: "secondary" })}
            >
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              Import from Excel
            </Link>
            <Link href="/team/new" className={buttonClasses()}>
              <UserPlus className="size-4" aria-hidden="true" />
              Add employee
            </Link>
          </div>
        )}
      </header>

      <div className="mt-8">
        <TeamTable
          employees={employees}
          companyLeaveDays={settings.annualLeaveDays}
        />
      </div>
    </div>
  );
}
