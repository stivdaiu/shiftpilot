import { redirect } from "next/navigation";
import { io } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import { AiSettingsForm } from "@/components/company/ai-settings-form";
import { aiApprovalsReady, getAiSettings, getAiStats } from "@/lib/ai-settings";
import { SettingsTabs } from "@/components/settings-tabs";
import { saveAiSettings } from "./ai-actions";

// AI settings: how much ShiftPilot AI may decide on its own. Only for owners and HR.
export default async function AiSettingsPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");
  if (employee.role !== "owner" && employee.role !== "hr")
    redirect("/settings");

  await io(); // "the last 30 days" depends on the current time
  const [ai, stats] = await Promise.all([
    getAiSettings(employee.company.id),
    getAiStats(30),
  ]);
  const t = await getTranslations("settings.account");

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">{t("title")}</h1>
      <SettingsTabs active="ai" showCompany />
      <div className="mt-8">
        <AiSettingsForm
          action={saveAiSettings}
          initial={ai}
          stats={stats}
          ready={aiApprovalsReady()}
        />
      </div>
    </div>
  );
}
