import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BookOpen, CircleAlert } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { embeddingsConfigured } from "@/lib/ai/model";
import { listHandbookDocuments } from "@/lib/handbook/server";
import { formatDay } from "@/lib/dates";
import { SettingsTabs } from "@/components/settings-tabs";
import {
  DeleteHandbookButton,
  TestSearchForm,
  UploadHandbookForm,
} from "./handbook-forms";

// The company handbook: ShiftPilot Assistant answers staff questions from these documents.
export default async function HandbookPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role !== "owner" && me.role !== "hr") redirect("/settings");

  const documents = await listHandbookDocuments();
  const ready = embeddingsConfigured();
  const locale = await getLocale();
  const t = await getTranslations("settings.handbook");
  const title = (await getTranslations("settings.account"))("title");
  const examples = (["sick", "overtime", "kitchen"] as const).map((k) =>
    t(`test.examples.${k}`),
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">{title}</h1>
      <SettingsTabs active="handbook" showCompany />
      <p className="mt-6 text-muted">{t("intro")}</p>
      {!ready && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-amber/50 bg-amber/10 px-3 py-2 text-sm text-ink">
          <CircleAlert
            className="mt-0.5 size-4 shrink-0 text-amber"
            aria-hidden="true"
          />
          {t("notReady")}
        </p>
      )}

      <section
        aria-labelledby="docs-heading"
        className="mt-6 rounded-2xl border border-line bg-surface"
      >
        <h2
          id="docs-heading"
          className="border-b border-line px-5 py-4 font-semibold text-ink sm:px-6"
        >
          {t("documents")}
        </h2>
        {documents.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <BookOpen className="size-8 text-muted" aria-hidden="true" />
            <p className="font-semibold text-ink">{t("emptyTitle")}</p>
            <p className="max-w-sm text-sm text-muted">{t("emptyText")}</p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {documents.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{d.title}</p>
                  <p className="truncate text-sm text-muted">
                    {t("docLine", {
                      file: d.fileName,
                      count: d.chunkCount,
                      date: formatDay(
                        new Date(d.createdAt),
                        { day: "numeric", month: "short", year: "numeric" },
                        locale,
                      ),
                    })}
                  </p>
                </div>
                <DeleteHandbookButton id={d.id} title={d.title} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="upload-heading"
        className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="upload-heading" className="font-semibold text-ink">
          {t("add.heading")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("add.intro")}</p>
        <div className="mt-5">
          <UploadHandbookForm />
        </div>
      </section>

      {documents.length > 0 && (
        <section
          aria-labelledby="test-heading"
          className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <h2 id="test-heading" className="font-semibold text-ink">
            {t("test.heading")}
          </h2>
          <p className="mt-1 text-sm text-muted">{t("test.intro")}</p>
          <div className="mt-5">
            <TestSearchForm examples={examples} />
          </div>
        </section>
      )}
    </div>
  );
}
