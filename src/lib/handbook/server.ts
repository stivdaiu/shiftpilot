import "server-only";
import { embed, embedMany } from "ai";
import { createClient } from "@/lib/supabase/server";
import { embeddingModel } from "@/lib/ai/model";
import type { Chunk } from "@/lib/handbook/chunk";

export type HandbookDocument = {
  id: string;
  title: string;
  fileName: string;
  chunkCount: number;
  charCount: number;
  createdAt: string;
};
export type HandbookHit = {
  chunkId: string;
  documentTitle: string;
  section: string | null;
  content: string;
  score: number;
};

export async function listHandbookDocuments(): Promise<HandbookDocument[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("handbook_documents")
    .select("id, title, file_name, chunk_count, char_count, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data.map((d) => ({
    id: d.id,
    title: d.title,
    fileName: d.file_name,
    chunkCount: d.chunk_count,
    charCount: d.char_count,
    createdAt: d.created_at,
  }));
}

// The text we turn into a vector: document + section + content, so each piece "knows" where it's from.
export const embeddingInput = (docTitle: string, c: Chunk) =>
  `${docTitle}${c.section ? ` > ${c.section}` : ""}\n${c.content}`;

// Vectors for many chunks at once (OpenAI accepts batches).
export async function embedChunks(docTitle: string, chunks: Chunk[]) {
  const { embeddings, usage } = await embedMany({
    model: embeddingModel(),
    values: chunks.map((c) => embeddingInput(docTitle, c)),
    maxParallelCalls: 2,
  });
  return { embeddings, tokens: usage.tokens };
}

// Hybrid search (meaning + words) over the caller's company handbook. Used by HR's test box
// now, and by the Policy agent in Step 13B.
export async function searchHandbook(
  question: string,
  count = 5,
): Promise<HandbookHit[]> {
  const { embedding } = await embed({
    model: embeddingModel(),
    value: question,
  });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_handbook", {
    query_embedding: JSON.stringify(embedding),
    query_text: question,
    match_count: count,
  });
  if (error) throw new Error(error.message);
  return (
    data as {
      chunk_id: string;
      document_title: string;
      section: string | null;
      content: string;
      score: number;
    }[]
  ).map((h) => ({
    chunkId: h.chunk_id,
    documentTitle: h.document_title,
    section: h.section,
    content: h.content,
    score: h.score,
  }));
}
