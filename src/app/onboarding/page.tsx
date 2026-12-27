import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee, requireUser } from "@/lib/auth";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { CompanyForm } from "./company-form";

export default async function OnboardingPage() {
  const user = await requireUser();
  // Already in a company? Continue where they left off.
  const employee = await getCurrentEmployee();
  if (employee)
    redirect(
      employee.company.onboarded ? "/dashboard" : "/onboarding/settings",
    );
  const t = await getTranslations("onboarding");

  return (
    <div className="flex flex-1 flex-col items-center bg-surface px-6 py-6">
      <div className="flex w-full items-center justify-between gap-4">
        <Logo />
        <LanguageSwitcher />
      </div>
      <main className="flex w-full max-w-sm flex-1 flex-col justify-center py-12">
        <p className="type-condensed text-lg font-semibold text-muted">
          {t("step1")}
        </p>
        <h1 className="type-display mt-1 text-3xl">{t("company.title")}</h1>
        <p className="mt-2 text-muted">{t("company.intro")}</p>
        <CompanyForm defaultName={user.fullName} />
      </main>
    </div>
  );
}
