"use server";

import { revalidatePath } from "next/cache";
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
  const me = await getCurrentEmployee();
  if (!me || !isManager(me.role))
    return { error: "Only the owner or HR can upload the handbook." };
  if (!embeddingsConfigured())
    return {
      error:
        "Handbook search isn't set up on this server (missing OpenAI key).",
    };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { error: "Choose a file to upload." };
  if (!HANDBOOK_TYPES.some((t) => file.name.toLowerCase().endsWith(t))) {
    return { error: "Upload a PDF, Word (.docx), .txt or .md file." };
  }
  if (file.size > MAX_HANDBOOK_BYTES)
    return { error: "The file is bigger than 4 MB. Split it into parts." };
  const title =
    formData.get("title")?.toString().trim().slice(0, 120) ||
    file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");

  let text: string;
  try {
    text = await extractText(file);
  } catch {
    return {
      error:
        "Couldn't read this file. If it's a scanned PDF (a picture of text), upload a Word or text version.",
    };
  }
  const chunks = chunkText(text);
  if (chunks.length === 0) {
    return {
      error:
        "No text found in this file. If it's a scanned PDF, upload a Word or text version.",
    };
  }
  if (chunks.length > MAX_CHUNKS)
    return { error: "This document is too long. Split it into parts." };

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
  if (docError || !doc)
    return { error: "Couldn't save the document. Please try again." };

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
    return {
      error:
        "Couldn't process the document (the AI service may be busy). Please try again.",
    };
  }

  revalidatePath("/settings/handbook");
  return {
    message: `Added “${title}”: ${chunks.length} sections are now searchable.`,
  };
}

export async function deleteHandbook(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = z.uuid().safeParse(formData.get("documentId"));
  if (!id.success) return { error: "Document not found." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("handbook_documents")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error || data.length === 0)
    return { error: "Couldn't remove the document." };
  revalidatePath("/settings/handbook");
  return { message: "Removed." };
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
  const me = await getCurrentEmployee();
  if (!me || !isManager(me.role))
    return { error: "Only the owner or HR can test the search." };
  const question =
    formData.get("question")?.toString().trim().slice(0, 300) ?? "";
  if (question.length < 3) return { error: "Type a question first." };
  try {
    return { question, hits: await searchHandbook(question, 3) };
  } catch {
    return { question, error: "Search failed. Please try again." };
  }
}
