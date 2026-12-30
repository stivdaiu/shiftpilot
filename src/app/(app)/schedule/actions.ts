"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { errorText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { flushOutbox } from "@/lib/email/outbox";
import { getCurrentEmployee } from "@/lib/auth";
import { getRegularWeek } from "@/lib/schedule-server";
import type { FormState } from "@/app/(auth)/actions";
import { dbText } from "@/i18n/server";
import { reportError } from "@/lib/sentry/report";
import { nameDefaultShifts } from "@/lib/defaults-server";
import type { ShiftInput } from "@/lib/schedule";

// The database checks every rule (migrations 0017 + 0018) and answers with a friendly
// message (code P0001), shown in the user's language (dbText). `fallback` is a key of
// schedule.actions in the messages.
type Fallback =
  | "dayFailed"
  | "regularFailed"
  | "defaultsFailed"
  | "typeFailed"
  | "typeChangeFailed";
async function dbError(
  error: { code?: string; message: string },
  fallback: Fallback,
): Promise<FormState> {
  if (error.code === "P0001") return { error: await dbText(error.message) };
  const t = await texts();
  if (error.code === "42501") return { error: t("cantChange") };
  reportError("schedule", error);
  return { error: t(fallback) };
}

const texts = () => getTranslations("schedule.actions");
const invalid = async (issues: { message: string }[]): Promise<FormState> => ({
  error: await errorText(issues[0].message),
});

async function requirePlanner() {
  const me = await getCurrentEmployee();
  return me && me.role !== "employee" ? me : null;
}
const notPlanner = async (): Promise<FormState> => ({
  error: (await texts())("notPlanner"),
});
const notTypeManager = async (): Promise<FormState> => ({
  error: (await texts())("notTypeManager"),
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "time");
const shiftInput = z.object({
  start: time,
  end: time,
  templateId: z.uuid().nullable(),
});
const shiftList = z.array(shiftInput).max(4, "shifts4");

// The forms send their shifts as JSON in a hidden field.
function parseJson(value: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(value ?? "[]"));
  } catch {
    return null;
  }
}

const toDb = (s: ShiftInput) => ({
  start_time: s.start,
  end_time: s.end,
  template_id: s.templateId,
});

// ---------- One day ----------

const daySchema = z.object({
  employeeId: z.uuid("person"),
  day: z.iso.date("day"),
  shifts: shiftList,
  note: z.string().trim().max(200, "note200"),
});

// Changes ONE day (the regular week stays the same), or puts it back to regular
// (the "Back to regular" button sends intent=reset).
export async function saveDay(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner())) return notPlanner();
  const parsed = daySchema.safeParse({
    employeeId: formData.get("employeeId"),
    day: formData.get("day"),
    shifts: parseJson(formData.get("shifts")),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return invalid(parsed.error.issues);
  const { employeeId, day, shifts, note } = parsed.data;

  const supabase = await createClient();
  const { error } =
    formData.get("intent") === "reset"
      ? await supabase.rpc("reset_day", { emp: employeeId, on_day: day })
      : await supabase.rpc("change_day", {
          emp: employeeId,
          on_day: day,
          day_shifts: shifts.map(toDb),
          day_note: note || null,
        });
  if (error) return dbError(error, "dayFailed");
  after(flushOutbox);

  revalidatePath("/schedule");
  return { message: (await texts())("saved") };
}

// ---------- The regular week ----------

// Read by the "Regular week" panel when it opens.
export async function loadRegularWeek(
  employeeId: string,
  onDay: string,
): Promise<{ week?: Record<number, ShiftInput[]>; error?: string }> {
  if (!(await requirePlanner())) return notPlanner();
  const t = await texts();
  const id = z.uuid().safeParse(employeeId);
  const day = z.iso.date().safeParse(onDay);
  if (!id.success || !day.success) return { error: t("personNotFound") };
  try {
    return { week: await getRegularWeek(id.data, day.data) };
  } catch {
    return { error: t("loadFailed") };
  }
}

const weekSchema = z.object({
  employeeId: z.uuid("person"),
  from: z.iso.date("changeStart"),
  week: z.array(shiftInput.extend({ weekday: z.number().int().min(1).max(7) })),
});

// Sets the regular week from a date on. Weeks before that date don't change.
export async function saveRegularWeek(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner())) return notPlanner();
  const parsed = weekSchema.safeParse({
    employeeId: formData.get("employeeId"),
    from: formData.get("from"),
    week: parseJson(formData.get("week")),
  });
  if (!parsed.success) return invalid(parsed.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_regular_week", {
    emp: parsed.data.employeeId,
    from_day: parsed.data.from,
    week: parsed.data.week.map((s) => ({ weekday: s.weekday, ...toDb(s) })),
  });
  if (error) return dbError(error, "regularFailed");
  after(flushOutbox);

  revalidatePath("/schedule");
  return { message: (await texts())("regularSaved") };
}

// ---------- Shift types ----------

export async function createDefaultTemplates(): Promise<FormState> {
  if (!(await requirePlanner())) return notTypeManager();
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_default_templates");
  if (error) return dbError(error, "defaultsFailed");
  await nameDefaultShifts();
  revalidatePath("/schedule", "layout");
  return { message: (await texts())("defaultsAdded") };
}

const templateSchema = z.object({
  name: z.string().trim().min(1, "shiftName").max(40, "name40"),
  start: time,
  end: time,
  color: z.enum(["morning", "evening", "night", "other"], "colour"),
});

function parseTemplate(formData: FormData) {
  return templateSchema.safeParse({
    name: formData.get("name"),
    start: formData.get("start"),
    end: formData.get("end"),
    color: formData.get("color"),
  });
}

export async function addTemplate(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await requirePlanner();
  if (!me) return notTypeManager();
  const parsed = parseTemplate(formData);
  if (!parsed.success) return invalid(parsed.error.issues);

  const supabase = await createClient();
  const { error } = await supabase.from("shift_templates").insert({
    company_id: me.company.id,
    name: parsed.data.name,
    start_time: parsed.data.start,
    end_time: parsed.data.end,
    color: parsed.data.color,
  });
  if (error) return dbError(error, "typeFailed");

  revalidatePath("/schedule", "layout");
  return { message: (await texts())("added", { name: parsed.data.name }) };
}

// Changing a shift type doesn't change shifts already planned with it.
export async function updateTemplate(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner())) return notTypeManager();
  const t = await texts();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: t("typeNotFound") };
  const parsed = parseTemplate(formData);
  if (!parsed.success) return invalid(parsed.error.issues);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shift_templates")
    .update({
      name: parsed.data.name,
      start_time: parsed.data.start,
      end_time: parsed.data.end,
      color: parsed.data.color,
    })
    .eq("id", id.data)
    .select("id");
  if (error) return dbError(error, "typeFailed");
  if (data.length === 0) return { error: t("typeNotFound") };

  revalidatePath("/schedule", "layout");
  return { message: t("saved") };
}

// Archive (hidden when planning) or bring back. Shift types are never deleted.
export async function setTemplateArchived(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner())) return notTypeManager();
  const t = await texts();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: t("typeNotFound") };
  const archived = formData.get("archived") === "true";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shift_templates")
    .update({ archived })
    .eq("id", id.data)
    .select("id");
  if (error) return dbError(error, "typeChangeFailed");
  if (data.length === 0) return { error: t("typeNotFound") };

  revalidatePath("/schedule", "layout");
  return { message: archived ? t("archived") : t("backInUse") };
}
