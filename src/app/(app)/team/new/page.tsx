import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { listTeamNames } from "@/lib/team-server";
import { EmployeeForm } from "../employee-form";

export default async function NewEmployeePage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role !== "owner" && me.role !== "hr") redirect("/team");

  const [teamNames, settings] = await Promise.all([
    listTeamNames(),
    getCompanySettings(me.company.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/team"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Team
      </Link>
      <h1 className="type-display mt-3 text-3xl">Add employee</h1>
      <p className="mt-2 text-muted">
        Next, you&apos;ll get an invite link to send them.
      </p>
      <section className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-8">
        <EmployeeForm
          teamNames={teamNames}
          companyLeaveDays={settings.annualLeaveDays}
          canEdit
        />
      </section>
    </div>
  );
}
