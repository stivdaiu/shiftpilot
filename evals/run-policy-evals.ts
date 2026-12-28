// Measures the policy agent: right facts, real sources, and "ask HR" when the handbook has no answer.
// It uses the same tool and instructions as the app, with the sample handbook in memory
// (same split into sections, OpenAI vectors, meaning + word search combined like the database).
// Run:  npm run eval:policy      (needs ANTHROPIC_API_KEY and OPENAI_API_KEY; ~17 questions, a few cents)
import { readFileSync } from "node:fs";
import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import {
  cosineSimilarity,
  embed,
  embedMany,
  generateText,
  isStepCount,
} from "ai";
import { chunkText } from "../src/lib/handbook/chunk";
import { assistantInstructions } from "../src/lib/ai/assistant-prompt";
import {
  searchHandbookTool,
  type SearchHandbookResult,
  type SearchHit,
} from "../src/lib/ai/policy-agent";
import { POLICY_CASES } from "./policy-cases";

const provider = process.env.AI_PROVIDER ?? "anthropic";
const modelId =
  process.env.AI_MODEL ??
  (provider === "openai" ? "gpt-5-mini" : "claude-haiku-5-5");
const model = provider === "openai" ? openai(modelId) : anthropic(modelId);
const embedder = openai.embeddingModel("text-embedding-3-small");

const DOC = "Staff handbook 2027";
const words = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .match(/[\p{L}\d]+/gu)
      ?.filter((w) => w.length > 2) ?? [],
  );

async function buildIndex() {
  const chunks = chunkText(
    readFileSync(
      "evals/fixtures/cafe-tirana-handbook.md",
      "utf8",
    ) /* run from the project folder */,
  );
  const { embeddings } = await embedMany({
    model: embedder,
    values: chunks.map(
      (c) => `${DOC}${c.section ? ` > ${c.section}` : ""}\n${c.content}`,
    ),
  });
  return chunks.map((c, i) => ({
    ...c,
    embedding: embeddings[i],
    words: words(`${c.section ?? ""} ${c.content}`),
  }));
}

// Hybrid search like public.search_handbook: rank by meaning and by words, combine with RRF.
function makeSearch(index: Awaited<ReturnType<typeof buildIndex>>) {
  return async (query: string): Promise<SearchHit[]> => {
    const { embedding } = await embed({ model: embedder, value: query });
    const q = words(query);
    const byMeaning = [...index].sort(
      (a, b) =>
        cosineSimilarity(b.embedding, embedding) -
        cosineSimilarity(a.embedding, embedding),
    );
    const overlap = (c: (typeof index)[number]) =>
      [...q].filter((w) => c.words.has(w)).length;
    const byWords = index
      .filter((c) => overlap(c) > 0)
      .sort((a, b) => overlap(b) - overlap(a));
    const score = new Map<(typeof index)[number], number>();
    byMeaning.forEach((c, i) =>
      score.set(c, (score.get(c) ?? 0) + 1 / (60 + i + 1)),
    );
    byWords.forEach((c, i) =>
      score.set(c, (score.get(c) ?? 0) + 1 / (60 + i + 1)),
    );
    return [...score.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([c]) => ({
        documentTitle: DOC,
        section: c.section,
        content: c.content,
      }));
  };
}

const ASK_HR = /\bHR\b|human resources|burime(t)? njerëzore|personel/i;

async function main() {
  console.log(
    `\nPolicy evals: ${POLICY_CASES.length} questions, model ${provider}/${modelId}\n`,
  );
  const search = makeSearch(await buildIndex());
  let correct = 0;
  let madeUpSources = 0;
  let errors = 0;

  for (const c of POLICY_CASES) {
    try {
      const result = await generateText({
        model,
        instructions: assistantInstructions("policy", {
          name: "Test Employee",
          role: "employee",
          company: "Café Tirana",
          today: "2026-12-10",
          weekday: "Thursday",
          time: "10:00",
          leaveTypes: [],
          language: "English",
          dateExample: "Friday 25 December",
        }),
        prompt: c.question,
        tools: { search_handbook: searchHandbookTool(search) },
        stopWhen: isStepCount(6),
        maxOutputTokens: 800,
      });
      const answer = result.text.trim();

      // Every [S1] in the answer must be a section the search really returned.
      const found = new Map(
        result.steps
          .flatMap((s) => s.toolResults)
          .flatMap((r) => (r.output as SearchHandbookResult).sources ?? [])
          .map((s) => [s.ref, s] as const),
      );
      const cited = [...new Set(answer.match(/S\d+/g) ?? [])];
      const fake = cited.filter((ref) => !found.has(ref));
      const citedSections = cited
        .map((ref) => found.get(ref)?.section ?? "")
        .filter(Boolean);

      const problems: string[] = [];
      if (fake.length) problems.push(`made-up source ${fake.join(", ")}`);
      if (c.notCovered) {
        if (!ASK_HR.test(answer)) problems.push("didn't say to ask HR");
      } else {
        for (const p of c.mustSay ?? [])
          if (!p.test(answer)) problems.push(`missing ${p}`);
        if (c.section && !citedSections.some((s) => s.includes(c.section!)))
          problems.push(`didn't cite "${c.section}"`);
      }
      for (const p of c.mustNotSay ?? [])
        if (p.test(answer)) problems.push(`said ${p}`);

      if (fake.length) madeUpSources++;
      if (problems.length === 0) correct++;
      console.log(
        `${problems.length ? (fake.length ? "🚨" : "❌") : "✅"} ${c.name}\n   → ${answer.replace(/\s+/g, " ").slice(0, 220)}`,
      );
      if (problems.length) console.log(`   problems: ${problems.join("; ")}`);
    } catch (e) {
      errors++;
      console.log(
        `⚠️  ${c.name}\n   → error: ${(e as Error).message.slice(0, 120)}`,
      );
    }
  }

  const pct = Math.round((correct / POLICY_CASES.length) * 100);
  console.log(
    `\nScore: ${correct}/${POLICY_CASES.length} correct (${pct}%)   Made-up sources: ${madeUpSources}   Errors: ${errors}\n`,
  );
  if (madeUpSources > 0 || pct < 80) process.exit(1);
}

main();
