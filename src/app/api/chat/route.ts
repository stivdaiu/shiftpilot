import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { getCurrentEmployee } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listLeaveTypes } from "@/lib/leave-server";
import { todayIn } from "@/lib/dates";
import { aiIsConfigured, chatModel } from "@/lib/ai/model";
import { leaveTools } from "@/lib/ai/leave-tools";
import { policyTools } from "@/lib/ai/policy-tools";
import { assistantInstructions } from "@/lib/ai/assistant-prompt";
import { routeMessage, transcriptFor } from "@/lib/ai/router";
import { allowRequest } from "@/lib/ai/rate-limit";

export const maxDuration = 30;

const MAX_MESSAGES = 20; // only the last 20 messages are sent to the model
const MAX_CHARS = 1000; // per user message

export async function POST(req: Request) {
  // An API answers with an error code instead of redirecting to the login page.
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims)
    return Response.json({ error: "Please log in again." }, { status: 401 });

  const me = await getCurrentEmployee();
  if (!me)
    return Response.json({ error: "Please log in again." }, { status: 401 });
  if (!aiIsConfigured())
    return Response.json(
      { error: "The assistant isn't set up yet (missing API key)." },
      { status: 503 },
    );
  if (!allowRequest(me.id)) {
    return Response.json(
      { error: "Too many messages. Please wait a few minutes." },
      { status: 429 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    messages?: UIMessage[];
  } | null;
  const messages = (body?.messages ?? []).slice(-MAX_MESSAGES);
  const last = messages.at(-1);
  const lastText =
    last?.parts.map((p) => (p.type === "text" ? p.text : "")).join("") ?? "";
  if (!last || last.role !== "user" || !lastText.trim()) {
    return Response.json({ error: "Write a message first." }, { status: 400 });
  }
  if (lastText.length > MAX_CHARS) {
    return Response.json(
      { error: `Messages can be at most ${MAX_CHARS} characters.` },
      { status: 400 },
    );
  }

  // 1. The supervisor picks the agent: time off, handbook (policy), both, or neither.
  const route = await routeMessage(chatModel(), transcriptFor(messages));
  const timeOff = route === "time_off" || route === "both";
  const policy = route === "policy" || route === "both";

  // 2. That agent answers, with only its own tools.
  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
  const types = timeOff ? await listLeaveTypes() : [];

  const result = streamText({
    model: chatModel(),
    instructions: assistantInstructions(route, {
      name: me.fullName,
      role: me.role,
      company: me.company.name,
      today,
      weekday: new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        weekday: "long",
      }).format(new Date(today + "T00:00:00Z")),
      leaveTypes: types.map((t) => t.name),
    }),
    messages: await convertToModelMessages(textOnly(messages)),
    tools: {
      ...(timeOff ? leaveTools(me) : {}),
      ...(policy ? policyTools() : {}),
    },
    stopWhen: isStepCount(6), // at most 6 model/tool rounds per message
    maxOutputTokens: 800,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}

// Earlier turns are sent as text only. Each message can go to a different agent, and the AI
// provider refuses old tool calls for tools the current agent doesn't have. The answers
// themselves already say what the tools found. (It also keeps the prompt smaller.)
function textOnly(messages: UIMessage[]): UIMessage[] {
  return messages
    .map((m) => ({ ...m, parts: m.parts.filter((p) => p.type === "text") }))
    .filter((m) => m.parts.length > 0);
}
