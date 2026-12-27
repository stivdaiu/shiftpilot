"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { errorText, dbText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// Leave types: owner/HR only. RLS and the database checks (0014) enforce the same rules.

// The messages are keys of "errors" in messages/*.json.
const nameSchema = z.string().trim().min(2, "name2").max(50, "name50");

const texts = () => getTranslations("timeOff.types");

const isManager = async () => {
  const me = await getCurrentEmployee();
  return me && (me.role === "owner" || me.role === "hr") ? me : null;
};

// The database's own messages are written for people ("Keep at least one leave type visible.").
async function explain(
  error: { code?: string; message: string },
  name?: string,
) {
  const t = await texts();
  if (error.code === "23505") return t("duplicate", { name: name ?? "" });
  if (error.code === "P0001") return dbText(error.message);
  return errorText("saveFailed");
}

function refresh() {
  revalidatePath("/time-off", "layout"); // the request form, balances, this screen
  revalidatePath("/settings/ai"); // the AI settings list the types too
}

export async function addLeaveType(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await texts();
  const me = await isManager();
  if (!me) return { error: t("ownerOrHr") };
  const name = nameSchema.safeParse(formData.get("name"));
  if (!name.success)
    return { error: await errorText(name.error.issues[0].message) };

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
  if (error) return { error: await explain(error, name.data) };
  refresh();
  return { message: t("added", { name: name.data }) };
}

export async function updateLeaveType(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await texts();
  if (!(await isManager())) return { error: t("ownerOrHr") };
  const id = z.uuid().safeParse(formData.get("typeId"));
  const name = nameSchema.safeParse(formData.get("name"));
  if (!id.success) return { error: t("notFound") };
  if (!name.success)
    return { error: await errorText(name.error.issues[0].message) };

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
  if (error) return { error: await explain(error, name.data) };
  if (data.length === 0) return { error: t("notFound") };
  refresh();
  return { message: t("saved") };
}

// Hide (people can't choose it any more; old requests keep it) or show again.
export async function setLeaveTypeVisible(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await texts();
  if (!(await isManager())) return { error: t("ownerOrHr") };
  const id = z.uuid().safeParse(formData.get("typeId"));
  if (!id.success) return { error: t("notFound") };
  const visible = formData.get("visible") === "true";

  const supabase = await createClient();
  const { error } = await supabase
    .from("leave_types")
    .update({ is_active: visible })
    .eq("id", id.data);
  if (error) return { error: await explain(error) };
  refresh();
  return { message: visible ? t("shownAgain") : t("hiddenDone") };
}

// Move a type one place up or down in the list (the order people see in the form).
export async function moveLeaveType(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await texts();
  if (!(await isManager())) return { error: t("ownerOrHr") };
  const id = z.uuid().safeParse(formData.get("typeId"));
  const direction = formData.get("direction") === "up" ? -1 : 1;
  if (!id.success) return { error: t("notFound") };

  const supabase = await createClient();
  const { data: types, error } = await supabase
    .from("leave_types")
    .select("id")
    .eq("is_system", false)
    .order("sort_order")
    .order("name");
  if (error) return { error: await explain(error) };
  const order = types.map((type) => type.id);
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
  if (results.some((r) => r.error)) return { error: t("orderFailed") };
  refresh();
  return {};
}
