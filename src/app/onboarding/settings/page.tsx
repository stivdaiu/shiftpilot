import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { CompanySettingsForm } from "@/components/company/company-settings-form";
import { finishSetup } from "./actions";

// Setup step 2: country, time zone, holiday days and working days.
export default async function SetupSettingsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");
  if (employee.company.onboarded) redirect("/dashboard");

  const settings = await getCompanySettings(employee.company.id);
  const t = await getTranslations("onboarding");
  const tc = await getTranslations("common");

  return (
    <div className="flex flex-1 flex-col items-center bg-surface px-6 py-6">
      <div className="flex w-full items-center justify-between gap-4">
        <Logo />
        <LanguageSwitcher />
      </div>
      <main className="w-full max-w-xl py-12">
        <p className="type-condensed text-lg font-semibold text-muted">
          {t("step2")}
        </p>
        <h1 className="type-display mt-1 text-3xl">
          {t("settings.title", { company: settings.name })}
        </h1>
        <p className="mt-2 mb-8 text-muted">{t("settings.intro")}</p>
        <CompanySettingsForm
          action={finishSetup}
          initial={settings}
          submitLabel={t("settings.finish")}
          pendingLabel={tc("saving")}
          detectTimezone
        />
      </main>
    </div>
  );
}
