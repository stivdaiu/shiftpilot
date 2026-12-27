"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import { embeddingsConfigured } from "@/lib/ai/model";
import { chunkText } from "@/lib/handbook/chunk";
import {
  extractText,
  HANDBOOK_TYPES,
  MAX_HANDBOOK_BYTES,
} from "@/lib/handbook/extract";
import {
  embedChunks,
  searchHandbook,
  type HandbookHit,
} from "@/lib/handbook/server";
import type { FormState } from "@/app/(auth)/actions";

const MAX_CHUNKS = 400; // about 400,000 characters, a very long handbook

const isManager = (role: string) => role === "owner" || role === "hr";

// Upload: read the text -> split into sections -> vectors (OpenAI) -> save.
// The document row is saved first; if anything fails after that, it's removed again.
export async function uploadHandbook(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("settings.handbook");
  const me = await getCurrentEmployee();
  if (!me || !isManager(me.role)) return { error: t("errors.onlyUpload") };
  if (!embeddingsConfigured()) return { error: t("errors.notSetUp") };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { error: t("errors.chooseFile") };
  if (!HANDBOOK_TYPES.some((ext) => file.name.toLowerCase().endsWith(ext))) {
    return { error: t("errors.fileType") };
  }
  if (file.size > MAX_HANDBOOK_BYTES) return { error: t("errors.tooBig") };
  const title =
    formData.get("title")?.toString().trim().slice(0, 120) ||
    file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");

  let text: string;
  try {
    text = await extractText(file);
  } catch {
    return { error: t("errors.unreadable") };
  }
  const chunks = chunkText(text);
  if (chunks.length === 0) {
    return { error: t("errors.noText") };
  }
  if (chunks.length > MAX_CHUNKS) return { error: t("errors.tooLong") };

  const supabase = await createClient();
  const { data: doc, error: docError } = await supabase
    .from("handbook_documents")
    .insert({
      company_id: me.company.id,
      title,
      file_name: file.name,
      chunk_count: chunks.length,
      char_count: text.length,
      uploaded_by: me.id,
    })
    .select("id")
    .single();
  if (docError || !doc) return { error: t("errors.saveFailed") };

  try {
    const { embeddings } = await embedChunks(title, chunks);
    const rows = chunks.map((c, i) => ({
      document_id: doc.id,
      company_id: me.company.id,
      chunk_index: i,
      section: c.section,
      content: c.content,
      embedding: JSON.stringify(embeddings[i]),
    }));
    // Save in batches of 100 rows.
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await supabase
        .from("handbook_chunks")
        .insert(rows.slice(i, i + 100));
      if (error) throw new Error(error.message);
    }
  } catch {
    await supabase.from("handbook_documents").delete().eq("id", doc.id); // don't leave a half-saved document
    return { error: t("errors.processFailed") };
  }

  revalidatePath("/settings/handbook");
  return {
    message: t("add.added", { title, count: chunks.length }),
  };
}

export async function deleteHandbook(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getTranslations("settings.handbook");
  const id = z.uuid().safeParse(formData.get("documentId"));
  if (!id.success) return { error: t("errors.notFound") };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("handbook_documents")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error || data.length === 0) return { error: t("errors.removeFailed") };
  revalidatePath("/settings/handbook");
  return { message: t("removed") };
}

export type SearchState = {
  question?: string;
  hits?: HandbookHit[];
  error?: string;
};

// HR's "test the search" box: shows which sections the assistant would read for a question.
export async function testHandbookSearch(
  _prev: SearchState,
  formData: FormData,
): Promise<SearchState> {
  const t = await getTranslations("settings.handbook.errors");
  const me = await getCurrentEmployee();
  if (!me || !isManager(me.role)) return { error: t("onlyTest") };
  const question =
    formData.get("question")?.toString().trim().slice(0, 300) ?? "";
  if (question.length < 3) return { error: t("typeQuestion") };
  try {
    return { question, hits: await searchHandbook(question, 3) };
  } catch {
    return { question, error: t("searchFailed") };
  }
}
