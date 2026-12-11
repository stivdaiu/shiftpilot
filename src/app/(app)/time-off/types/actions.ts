"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// Leave types: owner/HR only. RLS and the database checks (0014) enforce the same rules.

const nameSchema = z
  .string()
  .trim()
  .min(2, "Enter a name (at least 2 letters)")
  .max(50, "Keep the name under 50 characters");

const isManager = async () => {
  const me = await getCurrentEmployee();
  return me && (me.role === "owner" || me.role === "hr") ? me : null;
};

// The database's own messages are written for people ("Keep at least one leave type visible.").
function explain(error: { code?: string; message: string }, name?: string) {
  if (error.code === "23505")
    return `There’s already a leave type called “${name}”.`;
  if (error.code === "P0001") return error.message;
  return "Couldn’t save. Please try again.";
}

function refresh() {
  revalidatePath("/time-off", "layout"); // the request form, balances, this screen
  revalidatePath("/settings/ai"); // the AI settings list the types too
}

export async function addLeaveType(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await isManager();
  if (!me) return { error: "Only the owner or HR can change leave types." };
  const name = nameSchema.safeParse(formData.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("leave_types")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("leave_types").insert({
    company_id: me.company.id,
    name: name.data,
    uses_balance: formData.get("usesBalance") === "on",
    ai_decides: formData.get("aiDecides") === "on",
    sort_order: (last?.sort_order ?? 0) + 1,
  });
  if (error) return { error: explain(error, name.data) };
  refresh();
  return { message: `Added “${name.data}”. People can choose it now.` };
}

export async function updateLeaveType(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await isManager()))
    return { error: "Only the owner or HR can change leave types." };
  const id = z.uuid().safeParse(formData.get("typeId"));
  const name = nameSchema.safeParse(formData.get("name"));
  if (!id.success) return { error: "Leave type not found." };
  if (!name.success) return { error: name.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leave_types")
    .update({
      name: name.data,
      uses_balance: formData.get("usesBalance") === "on",
      ai_decides: formData.get("aiDecides") === "on",
    })
    .eq("id", id.data)
    .select("id");
  if (error) return { error: explain(error, name.data) };
  if (data.length === 0) return { error: "Leave type not found." };
  refresh();
  return { message: "Saved." };
}

// Hide (people can't choose it any more; old requests keep it) or show again.
export async function setLeaveTypeVisible(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await isManager()))
    return { error: "Only the owner or HR can change leave types." };
  const id = z.uuid().safeParse(formData.get("typeId"));
  if (!id.success) return { error: "Leave type not found." };
  const visible = formData.get("visible") === "true";

  const supabase = await createClient();
  const { error } = await supabase
    .from("leave_types")
    .update({ is_active: visible })
    .eq("id", id.data);
  if (error) return { error: explain(error) };
  refresh();
  return { message: visible ? "Shown again." : "Hidden." };
}

// Move a type one place up or down in the list (the order people see in the form).
export async function moveLeaveType(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await isManager()))
    return { error: "Only the owner or HR can change leave types." };
  const id = z.uuid().safeParse(formData.get("typeId"));
  const direction = formData.get("direction") === "up" ? -1 : 1;
  if (!id.success) return { error: "Leave type not found." };

  const supabase = await createClient();
  const { data: types, error } = await supabase
    .from("leave_types")
    .select("id")
    .eq("is_system", false)
    .order("sort_order")
    .order("name");
  if (error) return { error: explain(error) };
  const order = types.map((t) => t.id);
  const from = order.indexOf(id.data);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= order.length) return {};
  [order[from], order[to]] = [order[to], order[from]];

  // Number them 1, 2, 3… again (a company has at most 20 types).
  const results = await Promise.all(
    order.map((typeId, i) =>
      supabase
        .from("leave_types")
        .update({ sort_order: i + 1 })
        .eq("id", typeId),
    ),
  );
  if (results.some((r) => r.error))
    return { error: "Couldn’t change the order. Please try again." };
  refresh();
  return {};
}
