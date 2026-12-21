import "server-only";
import type { UIMessage } from "ai";
import { createClient } from "@/lib/supabase/server";
import type { Route } from "@/lib/ai/router";

// Saved assistant conversations (table assistant_messages, Step 13C).
// Everything runs as the logged-in user, so the database only ever returns their own messages.

export const KEEP_DAYS = 30;
const RATE_WINDOW_MINUTES = 5;
const RATE_LIMIT = 20; // messages per person in the window

type Row = {
  message_id: string;
  role: "user" | "assistant";
  parts: UIMessage["parts"];
};
const toMessage = (r: Row): UIMessage => ({
  id: r.message_id,
  role: r.role,
  parts: r.parts,
});

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

// The newest messages of one conversation, oldest first.
export async function loadConversation(
  conversationId: string,
  limit = 40,
): Promise<UIMessage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("message_id, role, parts")
    .eq("conversation_id", conversationId)
    .gte("created_at", daysAgo(KEEP_DAYS))
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data as Row[]).reverse().map(toMessage);
}

// The user's latest conversation (to show when the assistant opens), or nothing.
export async function loadLatestConversation(): Promise<{
  conversationId: string | null;
  messages: UIMessage[];
}> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("assistant_messages")
    .select("conversation_id")
    .gte("created_at", daysAgo(KEEP_DAYS))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return { conversationId: null, messages: [] };
  return {
    conversationId: data.conversation_id,
    messages: await loadConversation(data.conversation_id),
  };
}

type Me = { id: string; company: { id: string } };

// Save one message. Saving the same message twice is ignored (e.g. a retried request).
export async function saveMessage(
  me: Me,
  conversationId: string,
  message: UIMessage,
  route: Route | null = null,
) {
  const supabase = await createClient();
  const { error } = await supabase.from("assistant_messages").upsert(
    {
      company_id: me.company.id,
      employee_id: me.id,
      conversation_id: conversationId,
      message_id: message.id,
      role: message.role,
      parts: message.parts,
      // The database's list of routes (0009) doesn't have "schedule" yet, and would refuse the message.
      route: route === "schedule" ? null : route,
    },
    { onConflict: "employee_id,message_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
}

// Delete the user's messages older than 30 days (the database only allows deleting those).
export async function deleteOldMessages() {
  const supabase = await createClient();
  await supabase
    .from("assistant_messages")
    .delete()
    .lt("created_at", daysAgo(KEEP_DAYS));
}

// Rate limit, counted in the database: it works across server instances (Vercel) and restarts.
export async function allowRequest() {
  const supabase = await createClient();
  const since = new Date(
    Date.now() - RATE_WINDOW_MINUTES * 60 * 1000,
  ).toISOString();
  const { count, error } = await supabase
    .from("assistant_messages")
    .select("id", { count: "exact", head: true })
    .eq("role", "user")
    .gte("created_at", since);
  if (error) return true; // don't block people because of a counting error
  return (count ?? 0) < RATE_LIMIT;
}
