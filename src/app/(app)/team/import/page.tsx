import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { ImportForm } from "./import-form";

export default async function ImportPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role !== "owner" && me.role !== "hr") redirect("/team");

  const settings = await getCompanySettings(me.company.id);

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/team"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Team
      </Link>
      <h1 className="type-display mt-3 text-3xl">Import your staff list</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Upload an Excel (.xlsx) or CSV file with one person per row. Full name
        and Email are required, and so is Team for employees and managers (HR is
        company-wide). The team must already exist: add it on the Team page
        first. Role, Hours per week, Holiday days and Start date are optional;
        without a start date it&apos;s the day they&apos;re added. You&apos;ll
        see a preview before anything is saved.
      </p>
      <section className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-8">
        <ImportForm companyLeaveDays={settings.annualLeaveDays} />
      </section>
    </div>
  );
}
