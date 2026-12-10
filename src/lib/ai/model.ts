import "server-only";
import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

// Which AI to use is set in .env.local, so we can switch without changing code:
//   AI_PROVIDER=anthropic (default) or openai
//   AI_MODEL=claude-haiku-5-5 (default) / claude-sonnet-5-5 / gpt-5-mini ...
// The API keys are read automatically from ANTHROPIC_API_KEY / OPENAI_API_KEY.
export function chatModel(): LanguageModel {
  const provider = process.env.AI_PROVIDER ?? "anthropic";
  if (provider === "openai")
    return openai(process.env.AI_MODEL ?? "gpt-5-mini");
  return anthropic(process.env.AI_MODEL ?? "claude-haiku-5-5");
}

export function aiIsConfigured() {
  const provider = process.env.AI_PROVIDER ?? "anthropic";
  return Boolean(
    provider === "openai"
      ? process.env.OPENAI_API_KEY
      : process.env.ANTHROPIC_API_KEY,
  );
}

export const EMBEDDING_MODEL = "text-embedding-3-small"; // 1536 numbers per text
export const embeddingModel = () => openai.embeddingModel(EMBEDDING_MODEL);
export const embeddingsConfigured = () => Boolean(process.env.OPENAI_API_KEY);
