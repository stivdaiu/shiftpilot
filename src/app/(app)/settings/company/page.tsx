import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { CompanySettingsForm } from "@/components/company/company-settings-form";
import { saveSettings } from "@/app/onboarding/settings/actions";
import { SettingsTabs } from "@/components/settings-tabs";
import { ApprovalsSettingForm } from "@/components/company/approvals-setting-form";

export default async function CompanySettingsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");
  if (employee.role !== "owner" && employee.role !== "hr")
    redirect("/settings");

  const settings = await getCompanySettings(employee.company.id);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">Settings</h1>
      <SettingsTabs active="company" showCompany />
      <p className="mt-6 text-muted">
        These apply to everyone at your company.
      </p>
      <section className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8">
        <CompanySettingsForm
          action={saveSettings}
          initial={settings}
          submitLabel="Save changes"
          pendingLabel="Saving…"
          canEdit
        />
      </section>

      <section
        aria-labelledby="approvals-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="approvals-heading" className="font-semibold text-ink">
          Who approves time off
        </h2>
        <p className="mt-1 text-sm text-muted">
          HR and the owner can always decide. Nobody decides their own request.
        </p>
        <div className="mt-4">
          <ApprovalsSettingForm
            managersCanApprove={settings.managersCanApprove !== false}
          />
        </div>
      </section>
    </div>
  );
}
