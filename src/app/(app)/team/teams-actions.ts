"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import type { FormState } from "@/app/(auth)/actions";

// Teams: owner/HR add, rename and delete them. RLS and the database rules (0016) check the same.

const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter a team name")
  .max(60, "Keep the name under 60 characters");

async function isManager() {
  const me = await getCurrentEmployee();
  return me && (me.role === "owner" || me.role === "hr") ? me : null;
}

function explain(error: { code?: string; message: string }, name?: string) {
  if (error.code === "23505") return `There’s already a team called “${name}”.`;
  if (error.code === "P0001") return error.message;
  return "Couldn’t save. Please try again.";
}

function refresh() {
  revalidatePath("/team", "layout");
  revalidatePath("/time-off", "layout");
}

export async function addTeam(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await isManager();
  if (!me) return { error: "Only the owner or HR can add teams." };
  const name = nameSchema.safeParse(formData.get("name"));
  if (!name.success) return { error: name.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("teams")
    .insert({ company_id: me.company.id, name: name.data });
  if (error) return { error: explain(error, name.data) };
  refresh();
  return { message: `Added “${name.data}”.` };
}

export async function renameTeam(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await isManager()))
    return { error: "Only the owner or HR can rename teams." };
  const id = z.uuid().safeParse(formData.get("teamId"));
  const name = nameSchema.safeParse(formData.get("name"));
  if (!id.success) return { error: "Team not found." };
  if (!name.success) return { error: name.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teams")
    .update({ name: name.data })
    .eq("id", id.data)
    .select("id");
  if (error) return { error: explain(error, name.data) };
  if (data.length === 0) return { error: "Team not found." };
  refresh();
  return { message: "Renamed." };
}

// Only empty teams can be deleted (the database blocks it otherwise).
export async function deleteTeam(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await isManager()))
    return { error: "Only the owner or HR can delete teams." };
  const id = z.uuid().safeParse(formData.get("teamId"));
  if (!id.success) return { error: "Team not found." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teams")
    .delete()
    .eq("id", id.data)
    .select("id");
  if (error) return { error: explain(error) };
  if (data.length === 0) return { error: "Team not found." };
  refresh();
  return { message: "Deleted." };
}
