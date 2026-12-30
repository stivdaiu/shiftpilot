import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  generateId,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listLeaveTypes } from "@/lib/leave-server";
import { timeIn, todayIn } from "@/lib/dates";
import { formatDate } from "@/lib/schedule";
import { reportError } from "@/lib/sentry/report";
import { aiIsConfigured, chatModel } from "@/lib/ai/model";
import { leaveTools } from "@/lib/ai/leave-tools";
import { scheduleTools } from "@/lib/ai/schedule-tools";
import { policyTools } from "@/lib/ai/policy-tools";
import { assistantInstructions } from "@/lib/ai/assistant-prompt";
import { routeMessage, transcriptFor } from "@/lib/ai/router";
import {
  allowRequest,
  deleteOldMessages,
  loadConversation,
  saveMessage,
} from "@/lib/ai/history";

export const maxDuration = 30;

const MAX_MESSAGES = 20; // only the last 20 messages are sent to the model
const MAX_CHARS = 1000; // per user message

// The browser sends only the NEW message and the conversation id. The earlier messages are
// read from the database, so nobody can slip fake "assistant" messages into the conversation.
const bodySchema = z.object({
  conversationId: z.uuid(),
  message: z.object({
    id: z.string().min(1).max(100),
    role: z.literal("user"),
    parts: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  }),
});

export async function POST(req: Request) {
  // An API answers with an error code instead of redirecting to the login page.
  const t = await getTranslations("ai");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims)
    return Response.json({ error: t("chat.loginAgain") }, { status: 401 });

  const me = await getCurrentEmployee();
  if (!me)
    return Response.json({ error: t("chat.loginAgain") }, { status: 401 });
  if (!aiIsConfigured())
    return Response.json({ error: t("chat.notSetUp") }, { status: 503 });

  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success)
    return Response.json({ error: t("chat.empty") }, { status: 400 });
  const { conversationId } = body.data;
  const text = body.data.message.parts
    .map((p) => (p.type === "text" ? (p.text ?? "") : ""))
    .join("")
    .trim();
  if (!text) return Response.json({ error: t("chat.empty") }, { status: 400 });
  if (text.length > MAX_CHARS) {
    return Response.json(
      { error: t("chat.tooLong", { max: MAX_CHARS }) },
      { status: 400 },
    );
  }
  if (!(await allowRequest())) {
    return Response.json({ error: t("chat.tooMany") }, { status: 429 });
  }

  // Save the question first, then add it to the conversation from the database.
  const question: UIMessage = {
    id: body.data.message.id,
    role: "user",
    parts: [{ type: "text", text }],
  };
  try {
    await saveMessage(me, conversationId, question);
  } catch (e) {
    reportError("chat", e);
    return Response.json({ error: t("chat.saveFailed") }, { status: 500 });
  }
  const history = await loadConversation(conversationId, MAX_MESSAGES);
  const messages = history.some((m) => m.id === question.id)
    ? history
    : [...history, question];

  // 1. The supervisor picks the agent: time off, schedule, handbook (policy), both, or neither.
  const route = await routeMessage(chatModel(), transcriptFor(messages));
  const timeOff = route === "time_off" || route === "both";
  const schedule = timeOff || route === "schedule";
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
      time: timeIn(me.company.timezone),
      weekday: new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        weekday: "long",
      }).format(new Date(today + "T00:00:00Z")),
      leaveTypes: types.map((lt) => lt.name),
      language: t("languageName"),
      dateExample: formatDate(
        today,
        { weekday: "long", day: "numeric", month: "long" },
        await getLocale(),
      ),
    }),
    messages: await convertToModelMessages(textOnly(messages)),
    tools: {
      ...(timeOff ? timeOffTools(me) : {}),
      ...(schedule ? scheduleTools(me, today) : {}),
      ...(policy ? policyTools() : {}),
    },
    stopWhen: isStepCount(6), // at most 6 model/tool rounds per message
    onError: ({ error }) => reportError("chat", error),
    maxOutputTokens: 800,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      generateMessageId: generateId,
      // 3. Save the answer (with its tool results and sources) when it's complete.
      onEnd: async ({ messages: all }) => {
        const answer = all.at(-1);
        if (!answer || answer.role !== "assistant" || answer.parts.length === 0)
          return;
        try {
          await saveMessage(me, conversationId, answer, route);
          await deleteOldMessages();
        } catch (e) {
          // The user already has the answer on screen; it just won't be in the history.
          reportError("chat", e);
        }
      },
    }),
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

// The owner doesn't ask for time off or have a balance, so those two tools are left out.
const OWNER_HIDDEN = new Set(["prepare_leave_request", "get_holiday_balance"]);
function timeOffTools(me: Parameters<typeof leaveTools>[0] & { role: string }) {
  const tools = leaveTools(me);
  if (me.role !== "owner") return tools;
  return Object.fromEntries(
    Object.entries(tools).filter(([name]) => !OWNER_HIDDEN.has(name)),
  );
}
