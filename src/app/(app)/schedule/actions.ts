"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { flushOutbox } from "@/lib/email/outbox";
import { getCurrentEmployee } from "@/lib/auth";
import { getRegularWeek } from "@/lib/schedule-server";
import type { FormState } from "@/app/(auth)/actions";
import type { ShiftInput } from "@/lib/schedule";

// The database checks every rule (migrations 0017 + 0018) and answers with a friendly
// message (code P0001), so we show that text as it is.
function dbError(
  error: { code?: string; message: string },
  fallback: string,
): FormState {
  if (error.code === "P0001") return { error: error.message };
  if (error.code === "42501") return { error: "You can't change this." };
  return { error: fallback };
}

async function requirePlanner() {
  const me = await getCurrentEmployee();
  return me && me.role !== "employee" ? me : null;
}
const NOT_PLANNER: FormState = {
  error: "Only owners, HR and managers plan shifts.",
};

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "Enter a time like 08:00");
const shiftInput = z.object({
  start: time,
  end: time,
  templateId: z.uuid().nullable(),
});
const shiftList = z.array(shiftInput).max(4, "At most 4 shifts on a day");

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
  employeeId: z.uuid("Choose a person"),
  day: z.iso.date("Choose a day"),
  shifts: shiftList,
  note: z.string().trim().max(200, "Keep the note under 200 characters"),
});

// Changes ONE day (the regular week stays the same), or puts it back to regular
// (the "Back to regular" button sends intent=reset).
export async function saveDay(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner())) return NOT_PLANNER;
  const parsed = daySchema.safeParse({
    employeeId: formData.get("employeeId"),
    day: formData.get("day"),
    shifts: parseJson(formData.get("shifts")),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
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
  if (error) return dbError(error, "Couldn't save the day. Please try again.");
  after(flushOutbox);

  revalidatePath("/schedule");
  return { message: "Saved." };
}

// ---------- The regular week ----------

// Read by the "Regular week" panel when it opens.
export async function loadRegularWeek(
  employeeId: string,
  onDay: string,
): Promise<{ week?: Record<number, ShiftInput[]>; error?: string }> {
  if (!(await requirePlanner())) return NOT_PLANNER;
  const id = z.uuid().safeParse(employeeId);
  const day = z.iso.date().safeParse(onDay);
  if (!id.success || !day.success) return { error: "Person not found." };
  try {
    return { week: await getRegularWeek(id.data, day.data) };
  } catch {
    return { error: "Couldn't load the regular week." };
  }
}

const weekSchema = z.object({
  employeeId: z.uuid("Choose a person"),
  from: z.iso.date("Choose the day the change starts"),
  week: z.array(shiftInput.extend({ weekday: z.number().int().min(1).max(7) })),
});

// Sets the regular week from a date on. Weeks before that date don't change.
export async function saveRegularWeek(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner())) return NOT_PLANNER;
  const parsed = weekSchema.safeParse({
    employeeId: formData.get("employeeId"),
    from: formData.get("from"),
    week: parseJson(formData.get("week")),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_regular_week", {
    emp: parsed.data.employeeId,
    from_day: parsed.data.from,
    week: parsed.data.week.map((s) => ({ weekday: s.weekday, ...toDb(s) })),
  });
  if (error) return dbError(error, "Couldn't save the regular week.");
  after(flushOutbox);

  revalidatePath("/schedule");
  return { message: "Regular week saved." };
}

// ---------- Shift types ----------

export async function createDefaultTemplates(): Promise<FormState> {
  if (!(await requirePlanner()))
    return { error: "Only owners, HR and managers manage shift types." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_default_templates");
  if (error) return dbError(error, "Couldn't add the shift types.");
  revalidatePath("/schedule", "layout");
  return { message: "Added Morning, Evening and Night." };
}

const templateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the shift a name")
    .max(40, "Keep the name under 40 characters"),
  start: time,
  end: time,
  color: z.enum(["morning", "evening", "night", "other"], "Choose a colour"),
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
  if (!me) return { error: "Only owners, HR and managers manage shift types." };
  const parsed = parseTemplate(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("shift_templates").insert({
    company_id: me.company.id,
    name: parsed.data.name,
    start_time: parsed.data.start,
    end_time: parsed.data.end,
    color: parsed.data.color,
  });
  if (error) return dbError(error, "Couldn't save the shift type.");

  revalidatePath("/schedule", "layout");
  return { message: `Added ${parsed.data.name}.` };
}

// Changing a shift type doesn't change shifts already planned with it.
export async function updateTemplate(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner()))
    return { error: "Only owners, HR and managers manage shift types." };
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Shift type not found." };
  const parsed = parseTemplate(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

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
  if (error) return dbError(error, "Couldn't save the shift type.");
  if (data.length === 0) return { error: "Shift type not found." };

  revalidatePath("/schedule", "layout");
  return { message: "Saved." };
}

// Archive (hidden when planning) or bring back. Shift types are never deleted.
export async function setTemplateArchived(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await requirePlanner()))
    return { error: "Only owners, HR and managers manage shift types." };
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Shift type not found." };
  const archived = formData.get("archived") === "true";

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shift_templates")
    .update({ archived })
    .eq("id", id.data)
    .select("id");
  if (error) return dbError(error, "Couldn't change the shift type.");
  if (data.length === 0) return { error: "Shift type not found." };

  revalidatePath("/schedule", "layout");
  return { message: archived ? "Archived." : "Back in use." };
}
