"use server";

import { reportError } from "@/lib/sentry/report";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { errorText, dbText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { flushOutbox } from "@/lib/email/outbox";
import { getCurrentEmployee } from "@/lib/auth";
import { getEmployee, listMyTeam } from "@/lib/team-server";
import { getWeekSchedule } from "@/lib/schedule-server";
import { addDays, mondayOf } from "@/lib/schedule";
import { todayIn } from "@/lib/dates";
import type { DayShift } from "@/lib/swaps";
import type { FormState } from "@/app/(auth)/actions";

// The database checks every rule (migration 0021) and answers with a friendly
// message (code P0001), shown in the user's language (dbText).
async function dbError(error: {
  code?: string;
  message: string;
}): Promise<FormState> {
  if (error.code === "P0001") return { error: await dbText(error.message) };
  if (error.code !== "42501") reportError("swaps", error);
  return {
    error: await errorText(error.code === "42501" ? "cantDo" : "generic"),
  };
}

const texts = () => getTranslations("swaps.actions");
const invalid = async (issues: { message: string }[]): Promise<FormState> => ({
  error: await errorText(issues[0].message),
});

// After every change: show it, and send the emails it created.
function refresh() {
  after(flushOutbox);
  revalidatePath("/schedule", "layout");
  revalidatePath("/dashboard");
}

// ---------- Ask ----------

export type SwapColleague = { id: string; name: string; shifts: DayShift[] };
export type SwapOptions = { colleagues?: SwapColleague[]; error?: string };

// Read by the swap panel when it opens: the active colleagues of my team, each with
// their shifts of the next 4 weeks. Only days and times are sent to the browser.
export async function loadSwapOptions(): Promise<SwapOptions> {
  const t = await texts();
  const me = await getCurrentEmployee();
  if (!me) return { error: await errorText("cantDo") };
  try {
    const teamId = (await getEmployee(me.id))?.teamId;
    if (!teamId) return { error: t("needTeam") };

    const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
    const last = addDays(today, 27);
    // 4 weeks from today can touch 5 calendar weeks
    const mondays: string[] = [];
    for (let m = mondayOf(today); m <= last; m = addDays(m, 7)) mondays.push(m);

    const [members, ...weeks] = await Promise.all([
      listMyTeam(),
      ...mondays.map((m) => getWeekSchedule(teamId, m)),
    ]);
    const shiftsOf = (id: string) =>
      weeks
        .flat()
        .filter((p) => p.id === id)
        .flatMap((p) =>
          Object.entries(p.days).flatMap(([day, d]) =>
            d.shifts.map((s) => ({ day, start: s.start, end: s.end })),
          ),
        )
        .filter((s) => s.day >= today && s.day <= last)
        .sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start));

    return {
      colleagues: members
        .filter((m) => !m.isMe && m.role !== "owner" && m.role !== "hr")
        .map((m) => ({ id: m.id, name: m.fullName, shifts: shiftsOf(m.id) })),
    };
  } catch {
    return { error: t("loadFailed") };
  }
}

// The messages are keys of "errors" in messages/*.json.
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "chooseShift");
const requestSchema = z.object({
  day: z.iso.date("chooseShift"),
  start: time,
  kind: z.enum(["give_away", "swap"], "swapKind"),
  colleague: z.uuid("colleague").nullable(),
  theirDay: z.iso.date("theirShift").nullable(),
  theirStart: time.nullable(),
  note: z.string().trim().max(300, "note300"),
});

export async function requestSwap(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  // their shift arrives as "2026-12-25|08:00"
  const [theirDay, theirStart] = String(formData.get("theirShift") ?? "").split(
    "|",
  );
  const parsed = requestSchema.safeParse({
    day: formData.get("day"),
    start: formData.get("start"),
    kind: formData.get("kind"),
    colleague: formData.get("colleague") || null,
    theirDay: theirDay || null,
    theirStart: theirStart || null,
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return invalid(parsed.error.issues);
  const s = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_swap", {
    on_day: s.day,
    shift_start: s.start,
    swap_kind: s.kind,
    to_employee: s.colleague,
    their_on_day: s.kind === "swap" ? s.theirDay : null,
    their_shift_start: s.kind === "swap" ? s.theirStart : null,
    swap_note: s.note || null,
  });
  if (error) return dbError(error);

  refresh();
  return { message: (await texts())("sent") };
}

// ---------- Answer, decide, cancel ----------

const swapId = z.uuid("swapNotFound");

// A colleague accepts or declines.
export async function answerSwap(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = z
    .object({
      id: swapId,
      answer: z.enum(["accept", "decline"], "acceptOrDecline"),
    })
    .safeParse({ id: formData.get("id"), answer: formData.get("answer") });
  if (!parsed.success) return invalid(parsed.error.issues);
  const accept = parsed.data.answer === "accept";

  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_swap", {
    swap: parsed.data.id,
    accept,
  });
  if (error) return dbError(error);

  refresh();
  // Declining a request to the whole team changes nothing: the row stays, so say why.
  const t = await texts();
  return { message: accept ? t("accepted") : t("declined") };
}

// An approver approves (the schedule changes) or rejects.
export async function decideSwap(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = z
    .object({
      id: swapId,
      decision: z.enum(["approve", "reject"], "approveOrReject"),
      reason: z.string().trim().max(300, "reason300"),
    })
    .safeParse({
      id: formData.get("id"),
      decision: formData.get("decision"),
      reason: formData.get("reason") ?? "",
    });
  if (!parsed.success) return invalid(parsed.error.issues);
  const { id, decision, reason } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_swap", {
    swap: id,
    approve: decision === "approve",
    decide_reason: reason || null,
  });
  if (error) return dbError(error);

  refresh();
  const t = await texts();
  return { message: decision === "approve" ? t("approved") : t("rejected") };
}

export async function cancelSwap(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = swapId.safeParse(formData.get("id"));
  if (!id.success) return invalid(id.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_swap", { swap: id.data });
  if (error) return dbError(error);

  refresh();
  return { message: (await texts())("cancelled") };
}
