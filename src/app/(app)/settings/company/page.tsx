import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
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
  const t = await getTranslations("settings");
  const tc = await getTranslations("common");

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">{t("account.title")}</h1>
      <SettingsTabs active="company" showCompany />
      <p className="mt-6 text-muted">{t("company.intro")}</p>
      <section className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8">
        <CompanySettingsForm
          action={saveSettings}
          initial={settings}
          submitLabel={t("company.saveChanges")}
          pendingLabel={tc("saving")}
          canEdit
        />
      </section>

      <section
        aria-labelledby="approvals-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="approvals-heading" className="font-semibold text-ink">
          {t("company.approvals.heading")}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t("company.approvals.intro")}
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
