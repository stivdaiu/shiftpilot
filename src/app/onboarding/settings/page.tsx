import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { Logo } from "@/components/logo";
import { CompanySettingsForm } from "@/components/company/company-settings-form";
import { finishSetup } from "./actions";

// Setup step 2: country, time zone, holiday days and working days.
export default async function SetupSettingsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");
  if (employee.company.onboarded) redirect("/dashboard");

  const settings = await getCompanySettings(employee.company.id);

  return (
    <div className="flex flex-1 flex-col items-center bg-surface px-6 py-6">
      <div className="w-full">
        <Logo />
      </div>
      <main className="w-full max-w-xl py-12">
        <p className="type-condensed text-lg font-semibold text-muted">
          Step 2 of 2
        </p>
        <h1 className="type-display mt-1 text-3xl">
          How {settings.name} works
        </h1>
        <p className="mt-2 mb-8 text-muted">
          You can change all of this later in Settings.
        </p>
        <CompanySettingsForm
          action={finishSetup}
          initial={settings}
          submitLabel="Finish setup"
          pendingLabel="Saving…"
          detectTimezone
        />
      </main>
    </div>
  );
}
