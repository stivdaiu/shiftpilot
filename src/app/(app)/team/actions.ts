"use server";

import { reportError } from "@/lib/sentry/report";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { errorText, dbText } from "@/i18n/server";
import { createInvite, emailInvite } from "@/lib/email/invites";
import { flushOutbox } from "@/lib/email/outbox";
import { emailIsConfigured } from "@/lib/email/send";
import { getCurrentEmployee } from "@/lib/auth";
import { getEmployee } from "@/lib/team-server";
import { employeeSchema, readEmployeeForm } from "@/lib/team";
import { z } from "zod";
import { getRegularWeek, listTemplates } from "@/lib/schedule-server";
import {
  MAX_WEEKLY_HOURS,
  summarizeRegular,
  weeklyHours,
} from "@/lib/schedule";
import { todayIn } from "@/lib/dates";
import type { FormState } from "@/app/(auth)/actions";

async function requireManager() {
  const me = await getCurrentEmployee();
  if (!me || (me.role !== "owner" && me.role !== "hr")) {
    throw new Error("Only owners and HR can manage the team.");
  }
  return me;
}

// Adds a new person (status "invited") or saves changes to an existing one.
export async function saveEmployee(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await requireManager();
  const t = await getTranslations("team.actions");
  const parsed = employeeSchema.safeParse(readEmployeeForm(formData));
  if (!parsed.success)
    return { error: await errorText(parsed.error.issues[0].message) };

  const e = parsed.data;
  const id = formData.get("id")?.toString();
  const supabase = await createClient();

  // The regular shift (HR isn't scheduled; the form never sends the owner's role).
  // Checked before anything is saved.
  const scheduled = e.role !== "hr";
  const shift = scheduled ? await readShift(formData) : null;
  if (shift && "error" in shift) return { error: shift.error };

  // Editing: today's regular week, to see if the shift changed (owner/HR have none).
  const current = id ? await getEmployee(id) : null;
  if (id && !current) return { error: t("notFound") };
  const onShift =
    shift !== null && current?.role !== "owner" && current?.role !== "hr";
  const today = scheduleToday(me.company.timezone);
  const before =
    current && onShift
      ? summarizeRegular(await getRegularWeek(current.id, today))
      : null;
  const sameShift =
    before !== null &&
    shift !== null &&
    before.templateId === shift.templateId &&
    (shift.templateId === "" || before.days.join() === shift.days.join());

  // The server decides the hours. With a shift: the shift type's length × work days.
  // Without one (or a week with different shifts on some days, left as it is):
  // 40 for a new person, and an edit keeps the saved value.
  let contractHours: number | undefined = id ? undefined : 40;
  if (shift?.template && !(sameShift && before?.mixed)) {
    contractHours = weeklyHours(shift.template, shift.days.length);
    if (contractHours > MAX_WEEKLY_HOURS)
      return { error: t("over80", { max: MAX_WEEKLY_HOURS }) };
  }

  // No start_date or annual_leave_days here: an edit never changes them. A new
  // person starts today, with the company's holiday days (null = the default).
  const values = {
    full_name: e.fullName,
    email: e.email,
    phone: e.phone ?? null,
    job_title: e.jobTitle ?? null,
    role: e.role,
    team_id: e.role === "hr" ? null : (e.teamId ?? null),
    ...(contractHours !== undefined && {
      contract_hours_per_week: contractHours,
    }),
  };

  if (id && current) {
    if (current.hasLogin && current.email !== e.email) {
      return { error: t("emailLocked") };
    }
    const { data, error } = await supabase
      .from("employees")
      .update(values)
      .eq("id", id)
      .select("id");
    if (error) return { error: await friendlyError(error.code, error.message) };
    if (!data?.length) return { error: t("cantEdit") };
    revalidatePath("/team");

    // Only when the shift or the days changed, so other changes keep a detailed week.
    if (shift && onShift && !sameShift) {
      const failed = await setRegularWeek(id, today, shift.week);
      if (failed) return { notice: t("shiftNotSaved", { reason: failed }) };
      revalidatePath("/schedule");
    }
    return { message: t("saved") };
  }

  const { data, error } = await supabase
    .from("employees")
    .insert({
      ...values,
      company_id: me.company.id,
      start_date: companyToday(me.company.timezone), // the day they're added
      annual_leave_days: null,
    })
    .select("id")
    .single();
  if (error) return { error: await friendlyError(error.code, error.message) };

  revalidatePath("/team");
  let next = `/team/${data.id}?added=1`;
  if (emailIsConfigured()) {
    const invite = await createInvite(data.id);
    const sent =
      invite.error === undefined &&
      (await emailInvite(me, e.email, invite.token));
    next += `&invite=${sent ? "sent" : "failed"}`;
  }
  if (shift && shift.week.length > 0) {
    const failed = await setRegularWeek(data.id, today, shift.week);
    if (failed) next += `&shiftError=${encodeURIComponent(failed)}`;
    else revalidatePath("/schedule");
  }
  redirect(next);
}

// ---------- The person's regular shift ----------

const shiftSchema = z
  .object({
    templateId: z.union([z.literal(""), z.uuid("shiftFromList")]),
    days: z.array(z.coerce.number().int().min(1).max(7)),
  })
  .refine((s) => s.templateId === "" || s.days.length > 0, {
    message: "workDayOrNoShift",
  });

// The chosen shift type and work days, turned into a regular week.
async function readShift(formData: FormData) {
  const parsed = shiftSchema.safeParse({
    templateId: formData.get("shiftTemplateId") ?? "",
    days: formData.getAll("workDays"),
  });
  if (!parsed.success)
    return { error: await errorText(parsed.error.issues[0].message) };
  const { templateId } = parsed.data;
  const days = [...new Set(parsed.data.days)].sort();
  if (templateId === "")
    return { templateId, days: [], week: [], template: null };

  const template = (await listTemplates()).find((t) => t.id === templateId);
  if (!template) return { error: await errorText("shiftFromList") };
  return {
    templateId,
    days,
    template,
    week: days.map((weekday) => ({
      weekday,
      start_time: template.start,
      end_time: template.end,
      template_id: template.id,
    })),
  };
}

// Returns the database's message when it says no, or null when saved.
async function setRegularWeek(
  employeeId: string,
  fromDay: string,
  week: unknown[],
): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_regular_week", {
    emp: employeeId,
    from_day: fromDay,
    week,
  });
  if (!error) {
    after(flushOutbox); // they get a notification about it
    return null;
  }
  return error.code === "P0001"
    ? dbText(error.message)
    : (await getTranslations("team.actions"))("tryInSchedule");
}

// Today in the company's time zone, but never before the database's own date
// (set_regular_week only accepts today or later).
function scheduleToday(timeZone: string) {
  const local = companyToday(timeZone);
  const utc = new Date().toISOString().slice(0, 10);
  return local > utc ? local : utc;
}

// Today in the company's time zone, as YYYY-MM-DD.
function companyToday(timeZone: string) {
  return todayIn(timeZone).toISOString().slice(0, 10);
}

async function friendlyError(code: string | undefined, message: string) {
  if (code === "P0001") return dbText(message); // database rules have human messages
  const t = await getTranslations("team.actions");
  if (code === "23505" && message.includes("one_manager_per_team"))
    return t("oneManager");
  if (code === "23505") return t("emailTaken");
  if (code === "23503") return t("teamGone");
  reportError("team", { code });
  return message;
}

export type InviteState = { error?: string; message?: string; link?: string };

// Creates a fresh invite link (valid 7 days). Any older link stops working.
// The "Email the invite again" button (intent=email) also emails it.
export async function createInviteLink(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  const me = await requireManager();
  const employeeId = formData.get("employeeId")?.toString() ?? "";
  const invite = await createInvite(employeeId);
  if (invite.error !== undefined) return { error: invite.error };

  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  revalidatePath(`/team/${employeeId}`);
  const link = `${origin}/invite/${invite.token}`;
  if (formData.get("intent") !== "email") return { link };

  const person = await getEmployee(employeeId);
  const t = await getTranslations("team.invite");
  return person && (await emailInvite(me, person.email, invite.token))
    ? { link, message: t("emailed") }
    : { link, error: t("emailFailed") };
}

// Deactivate someone who left, or bring them back.
export async function setEmployeeActive(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const me = await requireManager();
  const id = formData.get("employeeId")?.toString() ?? "";
  const makeActive = formData.get("active") === "true";
  const t = await getTranslations("team.actions");
  if (id === me.id) return { error: t("notYourself") };

  const target = await getEmployee(id);
  if (!target) return { error: t("notFound") };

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
  if (error) return { error: await dbText(error.message) };
  if (!data?.length) return { error: t("cantChange") };

  revalidatePath("/team");
  revalidatePath(`/team/${id}`);
  return { message: makeActive ? t("reactivated") : t("deactivated") };
}

// Remove someone who was invited but never joined (e.g. added by mistake).
export async function removeInvitedEmployee(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireManager();
  const t = await getTranslations("team.actions");
  const id = formData.get("employeeId")?.toString() ?? "";
  const target = await getEmployee(id);
  if (!target || target.hasLogin) return { error: t("removeOnlyInvited") };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("employees")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) return { error: await dbText(error.message) };
  if (!data?.length) return { error: t("cantRemove") };

  revalidatePath("/team");
  redirect("/team");
}
