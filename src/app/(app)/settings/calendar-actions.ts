"use server";

import { reportError } from "@/lib/sentry/report";
import { revalidatePath } from "next/cache";
import { dbText } from "@/i18n/server";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/(auth)/actions";

// The private calendar link (migration 0022). The database only ever changes the
// logged-in person's own link, and ignores "with team" for employees.
async function dbError(error: {
  code?: string;
  message: string;
}): Promise<FormState> {
  if (error.code === "P0001") return { error: await dbText(error.message) };
  const t = await getTranslations("errors");
  if (error.code === "42501") return { error: t("cantDo") };
  reportError("calendar", error);
  return { error: t("generic") };
}

// Makes the first link, or a new one (the old link stops working).
export async function makeCalendarLink(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("make_calendar_feed", {
    with_team: formData.get("withTeam") === "true",
  });
  if (error) return dbError(error);
  revalidatePath("/settings");
  const t = await getTranslations("settings.account.calendar");
  return { message: t("ready") };
}

export async function setCalendarTeam(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_calendar_feed_team", {
    with_team: formData.get("withTeam") === "true",
  });
  if (error) return dbError(error);
  revalidatePath("/settings");
  const t = await getTranslations("settings.account.calendar");
  return { message: t("teamSaved") };
}

export async function removeCalendarLink(): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_calendar_feed");
  if (error) return dbError(error);
  revalidatePath("/settings");
  return {};
}
