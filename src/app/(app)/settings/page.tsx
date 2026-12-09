import { redirect } from "next/navigation";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { CompanySettingsForm } from "@/components/company/company-settings-form";
import { saveSettings } from "@/app/onboarding/settings/actions";
import { AiSettingsForm } from "@/components/company/ai-settings-form";
import { aiApprovalsReady, getAiSettings } from "@/lib/ai-settings";
import { saveAiSettings } from "./ai-actions";

// Company settings. Everyone can see them; only owners and HR can change them.
export default async function SettingsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");

  const [settings, ai] = await Promise.all([
    getCompanySettings(employee.company.id),
    getAiSettings(employee.company.id),
  ]);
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

      <section
        aria-labelledby="ai-heading"
        className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="ai-heading" className="type-display text-xl">
          AI approvals
        </h2>
        <p className="mt-1 text-sm text-muted">
          Every AI decision is saved with its reason, and managers can change it
          for 14 days.
        </p>
        {!aiApprovalsReady() && (
          <p className="mt-4 rounded-md border border-amber/50 bg-amber/10 px-3 py-2 text-sm text-ink">
            Not active on this server yet: it needs the AI key and the Supabase
            secret key in the server settings.
          </p>
        )}
        <div className="mt-6">
          <AiSettingsForm
            action={saveAiSettings}
            initial={ai}
            canEdit={canEdit}
          />
        </div>
      </section>
    </div>
  );
}
