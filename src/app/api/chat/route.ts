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
import { leaveInstructions } from "@/lib/ai/leave-prompt";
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

  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
  const types = await listLeaveTypes();

  const result = streamText({
    model: chatModel(),
    instructions: leaveInstructions({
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
    messages: await convertToModelMessages(messages),
    tools: leaveTools(me),
    stopWhen: isStepCount(6), // at most 6 model/tool rounds per message
    maxOutputTokens: 800,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
