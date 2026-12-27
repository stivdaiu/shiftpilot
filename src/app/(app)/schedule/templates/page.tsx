import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import { listTemplates } from "@/lib/schedule-server";
import {
  COLOR_DOT,
  formatHours,
  formatShift,
  shiftHours,
  type ShiftTemplate,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { DefaultTemplatesButton } from "../default-templates-button";
import {
  AddTemplateForm,
  ArchiveButton,
  EditTemplateForm,
} from "./template-forms";

// Shift types (templates): owner, HR and managers. Company-wide, never deleted:
// archived ones are hidden from the shift panel, old shifts keep them.
export default async function TemplatesPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role === "employee") redirect("/schedule");

  const [templates, t] = await Promise.all([
    listTemplates({ archived: true }),
    getTranslations("schedule.templates"),
  ]);
  const active = templates.filter((s) => !s.archived);
  const archived = templates.filter((s) => s.archived);

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/schedule"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {t("back")}
      </Link>
      <header className="mt-3">
        <h1 className="type-display text-3xl">{t("title")}</h1>
        <p className="mt-2 text-muted">{t("intro")}</p>
      </header>

      {templates.length === 0 && (
        <section className="mt-8 rounded-xl border border-amber/50 bg-amber/10 p-5">
          <h2 className="font-semibold text-ink">{t("startTitle")}</h2>
          <p className="mt-1 text-sm text-text">{t("startText")}</p>
          <div className="mt-4">
            <DefaultTemplatesButton />
          </div>
        </section>
      )}

      <section
        aria-labelledby="add-heading"
        className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="add-heading" className="font-semibold text-ink">
          {t("addTitle")}
        </h2>
        <div className="mt-4">
          <AddTemplateForm />
        </div>
      </section>

      <TemplateList title={t("inUse")} templates={active} empty={t("none")} />
      {archived.length > 0 && (
        <TemplateList
          title={t("archived")}
          templates={archived}
          empty=""
          muted
        />
      )}
    </div>
  );
}

async function TemplateList({
  title,
  templates,
  empty,
  muted,
}: {
  title: string;
  templates: ShiftTemplate[];
  empty: string;
  muted?: boolean;
}) {
  const [t, locale] = await Promise.all([
    getTranslations("schedule"),
    getLocale(),
  ]);
  return (
    <section
      aria-label={title}
      className="mt-6 rounded-xl border border-line bg-surface"
    >
      <h2 className="border-b border-line px-5 py-3 font-semibold text-ink">
        {title}{" "}
        <span className="font-normal text-muted">({templates.length})</span>
      </h2>
      {templates.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {templates.map((s) => (
            <li key={s.id} className={cn(muted && "opacity-70")}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3 focus-visible:outline-2 focus-visible:outline-amber">
                  <ChevronRight
                    className="size-4 shrink-0 text-muted transition group-open:rotate-90"
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      "size-2.5 shrink-0 rounded-full",
                      COLOR_DOT[s.color],
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">
                      {s.name}
                    </span>
                    <span className="type-condensed text-sm text-muted">
                      {formatShift(s)} ·{" "}
                      {formatHours(shiftHours(s.start, s.end), locale)} ·{" "}
                      {t(`colors.${s.color}`)}
                    </span>
                  </span>
                  <span className="text-xs text-muted group-open:hidden">
                    {t("templates.edit")}
                  </span>
                </summary>
                <div className="flex flex-col gap-4 border-t border-line bg-canvas/50 px-5 py-4">
                  <EditTemplateForm template={s} />
                  <div className="border-t border-line pt-3">
                    <ArchiveButton template={s} />
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
