import { redirect } from "next/navigation";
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

const EXAMPLES = [
  "Do I need a doctor's note when I'm sick?",
  "Is overtime paid extra?",
  "What should kitchen staff wear?",
];

// The company handbook: ShiftPilot Assistant answers staff questions from these documents.
export default async function HandbookPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role !== "owner" && me.role !== "hr") redirect("/settings");

  const documents = await listHandbookDocuments();
  const ready = embeddingsConfigured();

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">Settings</h1>
      <SettingsTabs active="handbook" showCompany />
      <p className="mt-6 text-muted">
        Upload your staff handbook and policies. ShiftPilot Assistant will
        answer staff questions from them, quoting the section it used.
      </p>
      {!ready && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-amber/50 bg-amber/10 px-3 py-2 text-sm text-ink">
          <CircleAlert
            className="mt-0.5 size-4 shrink-0 text-amber"
            aria-hidden="true"
          />
          Not active on this server yet: it needs the OpenAI key
          (OPENAI_API_KEY) in the server settings.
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
          Documents
        </h2>
        {documents.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <BookOpen className="size-8 text-muted" aria-hidden="true" />
            <p className="font-semibold text-ink">No handbook yet</p>
            <p className="max-w-sm text-sm text-muted">
              Upload one below. Until then, the assistant will say it can’t find
              the answer.
            </p>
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
                    {d.fileName}, {d.chunkCount}{" "}
                    {d.chunkCount === 1 ? "section" : "sections"}, added{" "}
                    {formatDay(new Date(d.createdAt), {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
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
          Add a document
        </h2>
        <p className="mt-1 text-sm text-muted">
          It’s split into sections and indexed, so questions find the right part
          even with different words. A new version? Upload it, then remove the
          old one.
        </p>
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
            Test the search
          </h2>
          <p className="mt-1 text-sm text-muted">
            See which sections the assistant would read to answer a question.
          </p>
          <div className="mt-5">
            <TestSearchForm examples={EXAMPLES} />
          </div>
        </section>
      )}
    </div>
  );
}
