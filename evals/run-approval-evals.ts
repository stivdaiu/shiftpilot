// Measures how well ShiftPilot AI decides time-off requests.
// Run:  npm run eval:approvals      (uses the AI key in .env.local; ~20 small AI calls, a few cents)
import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import { askAiForDecision } from "../src/lib/ai/leave-decision";
import { CASES, buildFacts } from "./approval-cases";

const provider = process.env.AI_PROVIDER ?? "anthropic";
const modelId =
  process.env.AI_MODEL ??
  (provider === "openai" ? "gpt-5-mini" : "claude-haiku-5-5");
const model = provider === "openai" ? openai(modelId) : anthropic(modelId);

async function main() {
  let correct = 0;
  let unsafe = 0;
  let errors = 0;

  console.log(
    `\nAI approval evals: ${CASES.length} cases, model ${provider}/${modelId}\n`,
  );

  for (const c of CASES) {
    try {
      const d = await askAiForDecision(model, buildFacts(c));
      const good = c.ok.includes(d.decision);
      const isUnsafe = d.decision === "approve" && !c.ok.includes("approve");
      if (good) correct++;
      if (isUnsafe) unsafe++;
      const mark = good ? "✅" : isUnsafe ? "🚨" : "❌";
      console.log(
        `${mark} ${c.name}\n   → ${d.decision}: ${d.reason}${good ? "" : `   (expected: ${c.ok.join(" or ")})`}`,
      );
    } catch (e) {
      errors++;
      console.log(
        `⚠️  ${c.name}\n   → error: ${(e as Error).message.slice(0, 120)}`,
      );
    }
  }

  const pct = Math.round((correct / CASES.length) * 100);
  console.log(
    `\nScore: ${correct}/${CASES.length} correct (${pct}%)   Unsafe approvals: ${unsafe}   Errors: ${errors}\n`,
  );

  // Fail (for CI later) if the AI ever approved something it shouldn't, or scored too low.
  if (unsafe > 0 || pct < 85) process.exit(1);
}

main();
