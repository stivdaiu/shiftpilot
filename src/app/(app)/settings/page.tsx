import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { CompanySettingsForm } from "@/components/company/company-settings-form";
import { saveSettings } from "@/app/onboarding/settings/actions";

// Company settings. Everyone can see them; only owners and HR can change them.
export default async function SettingsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");

  const settings = await getCompanySettings(employee.company.id);
  const canEdit = employee.role === "owner" || employee.role === "hr";

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">Company settings</h1>
      <p className="mt-2 text-muted">
        {canEdit
          ? "These apply to everyone at your company."
          : "Only owners and HR can change these settings."}
      </p>
      <section className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-8">
        <CompanySettingsForm
          action={saveSettings}
          initial={settings}
          submitLabel="Save changes"
          pendingLabel="Saving…"
          canEdit={canEdit}
        />
      </section>
    </div>
  );
}
