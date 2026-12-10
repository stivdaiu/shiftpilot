// Measures the supervisor: does each message go to the right agent?
// Run:  npm run eval:routing      (uses the AI key in .env.local; ~30 tiny AI calls, under a cent)
import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import { routeMessage } from "../src/lib/ai/router";
import { ROUTE_CASES } from "./route-cases";

const provider = process.env.AI_PROVIDER ?? "anthropic";
const modelId =
  process.env.AI_MODEL ??
  (provider === "openai" ? "gpt-5-mini" : "claude-haiku-5-5");
const model = provider === "openai" ? openai(modelId) : anthropic(modelId);

async function main() {
  let correct = 0;
  let lost = 0; // a real question sent to "other" (the user gets no help): the worst mistake

  console.log(
    `\nRouting evals: ${ROUTE_CASES.length} cases, model ${provider}/${modelId}\n`,
  );

  for (const c of ROUTE_CASES) {
    const transcript = [...(c.before ?? []), `User: ${c.message}`].join("\n");
    const route = await routeMessage(model, transcript);
    const good = c.ok.includes(route);
    const isLost = route === "other" && !c.ok.includes("other");
    if (good) correct++;
    if (isLost) lost++;
    const mark = good ? "✅" : isLost ? "🚨" : "❌";
    console.log(
      `${mark} ${c.name.padEnd(32)} → ${route}${good ? "" : `   (expected: ${c.ok.join(" or ")})`}`,
    );
  }

  const pct = Math.round((correct / ROUTE_CASES.length) * 100);
  console.log(
    `\nScore: ${correct}/${ROUTE_CASES.length} correct (${pct}%)   Real questions lost to "other": ${lost}\n`,
  );
  if (lost > 0 || pct < 85) process.exit(1);
}

main();
