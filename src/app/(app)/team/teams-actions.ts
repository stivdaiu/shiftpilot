"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { errorText, dbText } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// Teams: owner/HR add, rename and delete them. RLS and the database rules (0016) check the same.

// The messages are keys of "errors" in messages/*.json.
const nameSchema = z.string().trim().min(1, "teamName").max(60, "name60");

const texts = () => getTranslations("team.teams");

async function isManager() {
  const me = await getCurrentEmployee();
  return me && (me.role === "owner" || me.role === "hr") ? me : null;
}

async function explain(
  error: { code?: string; message: string },
  name?: string,
) {
  if (error.code === "23505")
    return (await texts())("duplicate", { name: name ?? "" });
  if (error.code === "P0001") return dbText(error.message);
  return errorText("saveFailed");
}

function refresh() {
  revalidatePath("/team", "layout");
  revalidatePath("/time-off", "layout");
}

export async function addTeam(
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
  const { error } = await supabase
    .from("teams")
    .insert({ company_id: me.company.id, name: name.data });
  if (error) return { error: await explain(error, name.data) };
  refresh();
  return { message: t("added", { name: name.data }) };
}

export async function renameTeam(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await texts();
  if (!(await isManager())) return { error: t("ownerOrHr") };
  const id = z.uuid().safeParse(formData.get("teamId"));
  const name = nameSchema.safeParse(formData.get("name"));
  if (!id.success) return { error: t("notFound") };
  if (!name.success)
    return { error: await errorText(name.error.issues[0].message) };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teams")
    .update({ name: name.data })
    .eq("id", id.data)
    .select("id");
  if (error) return { error: await explain(error, name.data) };
  if (data.length === 0) return { error: t("notFound") };
  refresh();
  return { message: t("renamed") };
}

// Only empty teams can be deleted (the database blocks it otherwise).
export async function deleteTeam(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await texts();
  if (!(await isManager())) return { error: t("ownerOrHr") };
  const id = z.uuid().safeParse(formData.get("teamId"));
  if (!id.success) return { error: t("notFound") };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teams")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error) return { error: await explain(error) };
  if (data.length === 0) return { error: t("notFound") };
  refresh();
  return { message: t("deleted") };
}
