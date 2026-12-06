import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentEmployee = {
  id: string;
  fullName: string;
  role: "owner" | "hr" | "manager" | "employee";
  company: { id: string; name: string; timezone: string };
};

// Returns the logged-in user's id and email, or sends them to /login.
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");

  return {
    id: data.claims.sub,
    email: data.claims.email as string,
    fullName:
      (data.claims.user_metadata?.full_name as string | undefined) ?? "",
  };
}

// Returns the logged-in user's employee record + company, or null if they
// haven't created or joined a company yet. RLS makes sure they only get their own row.
export async function getCurrentEmployee(): Promise<CurrentEmployee | null> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("employees")
    .select("id, full_name, role, company:companies (id, name, timezone)")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data || !data.company) return null;

  const company = data.company as unknown as {
    id: string;
    name: string;
    timezone: string;
  };
  return {
    id: data.id,
    fullName: data.full_name,
    role: data.role,
    company: { id: company.id, name: company.name, timezone: company.timezone },
  };
}
