"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth";
import { getEmployee } from "@/lib/team-server";
import { employeeSchema, readEmployeeForm } from "@/lib/team";
import type { FormState } from "@/app/(auth)/actions";

async function requireManager() {
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr")) {
    throw new Error("Only owners and HR can manage the team.");
  }
  return me;
}

// Finds the team by name, or creates it. Returns its id (or null for "no team").
async function resolveTeamId(companyId: string, name: string | undefined) {
  if (!name) return null;
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("teams")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (existing) return existing.id as string;

  const { data, error } = await supabase
    .from("teams")
    .insert({ company_id: companyId, name })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

// Adds a new person (status "invited") or saves changes to an existing one.
export async function saveEmployee(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await requireManager();
  const parsed = employeeSchema.safeParse(readEmployeeForm(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const e = parsed.data;
  const id = formData.get("id")?.toString();
  const supabase = await createClient();

  const values = {
    full_name: e.fullName,
    email: e.email,
    phone: e.phone ?? null,
    job_title: e.jobTitle ?? null,
    role: e.role,
    team_id: await resolveTeamId(me.company.id, e.teamName),
    contract_hours_per_week: e.contractHours,
    annual_leave_days: e.annualLeaveDays ?? null,
    start_date: e.startDate ?? null,
  };

  if (id) {
    const current = await getEmployee(id);
    if (!current) return { error: "This person was not found." };
    if (current.hasLogin && current.email !== e.email) {
      return {
        error:
          "The email can't change after someone has joined, because it's their login.",
      };
    }
    const { data, error } = await supabase
      .from("employees")
      .update(values)
      .eq("id", id)
      .select("id");
    if (error) return { error: friendlyError(error.code, error.message) };
    if (!data?.length) return { error: "You can't edit this person." };
    revalidatePath("/team");
    return { message: "Changes saved." };
  }

  const { data, error } = await supabase
    .from("employees")
    .insert({ ...values, company_id: me.company.id })
    .select("id")
    .single();
  if (error) return { error: friendlyError(error.code, error.message) };

  revalidatePath("/team");
  redirect(`/team/${data.id}?added=1`);
}

function friendlyError(code: string | undefined, message: string) {
  if (code === "23505")
    return "Someone with this email is already in your team.";
  return message;
}

export type InviteState = { error?: string; link?: string };

// Creates a fresh invite link (valid 7 days). Any older link stops working.
export async function createInviteLink(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  await requireManager();
  const employeeId = formData.get("employeeId")?.toString() ?? "";
  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("create_invite", {
    target_employee: employeeId,
  });
  if (error) return { error: error.message };

  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  revalidatePath(`/team/${employeeId}`);
  return { link: `${origin}/invite/${token}` };
}

// Deactivate someone who left, or bring them back.
export async function setEmployeeActive(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await requireManager();
  const id = formData.get("employeeId")?.toString() ?? "";
  const makeActive = formData.get("active") === "true";
  if (id === me.id) return { error: "You can't deactivate yourself." };

  const target = await getEmployee(id);
  if (!target) return { error: "This person was not found." };

  // People who never joined go back to "invited", not "active".
  const status = makeActive
    ? target.hasLogin
      ? "active"
      : "invited"
    : "inactive";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .update({ status })
    .eq("id", id)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can't change this person." };

  revalidatePath("/team");
  revalidatePath(`/team/${id}`);
  return {
    message: makeActive
      ? "Reactivated."
      : "Deactivated. They can no longer log in.",
  };
}

// Remove someone who was invited but never joined (e.g. added by mistake).
export async function removeInvitedEmployee(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireManager();
  const id = formData.get("employeeId")?.toString() ?? "";
  const target = await getEmployee(id);
  if (!target || target.hasLogin)
    return { error: "Only people who haven't joined yet can be removed." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can't remove this person." };

  revalidatePath("/team");
  redirect("/team");
}
