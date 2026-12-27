"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { FileText, Search, Trash2, Upload } from "lucide-react";
import type { FormState } from "@/app/(auth)/actions";
import { Field } from "@/components/field";
import { FormMessage } from "@/components/form-message";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/button";
import {
  deleteHandbook,
  testHandbookSearch,
  uploadHandbook,
  type SearchState,
} from "./actions";

type UploadState = FormState & { done?: number };

export function UploadHandbookForm() {
  const t = useTranslations("settings.handbook.add");
  // `done` changes after a successful upload, which empties the form.
  const [state, action] = useActionState<UploadState, FormData>(
    async (prev, formData) => {
      const result = await uploadHandbook(prev, formData);
      return { ...result, done: (prev.done ?? 0) + (result.message ? 1 : 0) };
    },
    {},
  );

  return (
    <form action={action} className="flex flex-col gap-4">
      <UploadFields key={state.done ?? 0} />
      <FormMessage error={state.error} message={state.message} />
      <SubmitButton pendingText={t("pending")}>{t("submit")}</SubmitButton>
    </form>
  );
}

// The file picker and title. A new `key` after each upload gives a fresh, empty start.
function UploadFields() {
  const t = useTranslations("settings.handbook.add");
  const [fileName, setFileName] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-canvas px-6 py-8 text-center transition hover:border-ink focus-within:border-ink">
        <Upload className="size-6 text-muted" aria-hidden="true" />
        <span className="font-semibold text-ink">
          {fileName ?? t("choose")}
        </span>
        <span className="text-sm text-muted">{t("types")}</span>
        <input
          type="file"
          name="file"
          accept=".pdf,.docx,.txt,.md"
          required
          className="sr-only"
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
        />
      </label>
      <Field
        label={t("title")}
        name="title"
        maxLength={120}
        placeholder={t("titlePlaceholder")}
        hint={t("titleHint")}
      />
    </div>
  );
}

export function DeleteHandbookButton({
  id,
  title,
}: {
  id: string;
  title: string;
}) {
  const t = useTranslations("settings.handbook");
  const [state, action, pending] = useActionState<FormState, FormData>(
    deleteHandbook,
    {},
  );
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="documentId" value={id} />
      {state.error && (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      )}
      <button
        type="submit"
        disabled={pending}
        aria-label={t("remove", { title })}
        className="rounded-md p-2 text-muted hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50 disabled:opacity-50"
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </form>
  );
}

// Type a question and see which sections the assistant would read to answer it.
export function TestSearchForm({ examples }: { examples: string[] }) {
  const t = useTranslations("settings.handbook.test");
  const [state, action, pending] = useActionState<SearchState, FormData>(
    testHandbookSearch,
    {},
  );
  const [question, setQuestion] = useState("");

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex gap-2">
        <label htmlFor="test-question" className="sr-only">
          {t("question")}
        </label>
        <input
          id="test-question"
          name="question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder={t("placeholder")}
          className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
        />
        <Button type="submit" disabled={pending || question.trim().length < 3}>
          <Search className="size-4" aria-hidden="true" />
          {pending ? t("searching") : t("search")}
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {examples.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => setQuestion(q)}
            className="rounded-full border border-dashed border-line px-3 py-1 text-xs text-text hover:border-ink hover:text-ink"
          >
            {q}
          </button>
        ))}
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state.hits && (
        <div aria-live="polite">
          {state.hits.length === 0 ? (
            <p className="text-sm text-muted">{t("nothing")}</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {state.hits.map((h, i) => (
                <li
                  key={h.chunkId}
                  className="rounded-xl border border-line bg-canvas p-4"
                >
                  <p className="flex items-center gap-2 text-sm">
                    <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-canvas">
                      {i + 1}
                    </span>
                    <span className="font-semibold text-ink">
                      {h.section ?? t("noHeading")}
                    </span>
                    <span className="flex items-center gap-1 truncate text-muted">
                      <FileText
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      {h.documentTitle}
                    </span>
                  </p>
                  <p className="mt-2 text-sm text-text">
                    {h.content.length > 320
                      ? h.content.slice(0, 320) + "…"
                      : h.content}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
