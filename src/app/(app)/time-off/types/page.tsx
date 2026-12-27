import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import { listAllLeaveTypes } from "@/lib/leave-server";
import { getAiSettings } from "@/lib/ai-settings";
import { todayIn } from "@/lib/dates";
import { AddLeaveTypeForm, LeaveTypeRow } from "./type-forms";

// Leave types (owner/HR): what people can choose when they ask for time off.
export default async function LeaveTypesPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role !== "owner" && me.role !== "hr") redirect("/time-off");

  await io(); // "this year" depends on today
  const year = Number(todayIn(me.company.timezone).toISOString().slice(0, 4));
  const [types, ai] = await Promise.all([
    listAllLeaveTypes(year),
    getAiSettings(me.company.id),
  ]);
  const t = await getTranslations("timeOff.types");
  const aiOn = ai.enabled;
  const visible = types.filter((type) => type.isActive).length;

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/time-off"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {t("back")}
      </Link>
      <header className="mt-3">
        <h1 className="type-display text-3xl">{t("title")}</h1>
        <p className="mt-2 text-muted">{t("intro")}</p>
      </header>

      <section
        aria-labelledby="types-heading"
        className="mt-8 rounded-xl border border-line bg-surface"
      >
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 id="types-heading" className="font-semibold text-ink">
            {t("yours")}
          </h2>
          <p className="text-sm text-muted">
            {types.length > visible
              ? t("shownHidden", {
                  shown: visible,
                  hidden: types.length - visible,
                })
              : t("shown", { shown: visible })}
          </p>
        </div>
        <ul className="divide-y divide-line">
          {types.map((type, i) => (
            <LeaveTypeRow
              key={type.id}
              type={type}
              aiOn={aiOn}
              first={i === 0}
              last={i === types.length - 1}
            />
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="add-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="add-heading" className="font-semibold text-ink">
          {t("addTitle")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("addIntro")}</p>
        <div className="mt-4">
          <AddLeaveTypeForm aiOn={aiOn} />
        </div>
      </section>
    </div>
  );
}
