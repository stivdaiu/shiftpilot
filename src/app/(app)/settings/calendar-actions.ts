"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/app/(auth)/actions";

// The private calendar link (migration 0022). The database only ever changes the
// logged-in person's own link, and ignores "with team" for employees.
function dbError(error: { code?: string; message: string }): FormState {
  if (error.code === "P0001") return { error: error.message };
  if (error.code === "42501") return { error: "You can't do this." };
  return { error: "Something went wrong. Please try again." };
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
  return { message: "Your calendar link is ready." };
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
  return {
    message: "Saved. Your calendar app shows it after its next update.",
  };
}

export async function removeCalendarLink(): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_calendar_feed");
  if (error) return dbError(error);
  revalidatePath("/settings");
  return {};
}
