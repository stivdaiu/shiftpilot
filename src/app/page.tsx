import { Suspense } from "react";
import { connection } from "next/server";

// Checks that the app can reach Supabase with the keys in the environment.
async function SupabaseStatus() {
  await connection(); // run on every request, not at build time

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  let ok = false;
  let message = "Supabase keys are missing";

  if (url && key) {
    try {
      const res = await fetch(`${url}/auth/v1/health`, {
        headers: { apikey: key },
        cache: "no-store",
      });
      ok = res.ok;
      message = res.ok
        ? "Connected to Supabase"
        : `Supabase answered ${res.status}`;
    } catch {
      message = "Could not reach Supabase";
    }
  }

  return (
    <p
      className={`rounded-full px-4 py-1 text-sm font-medium ${
        ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
      }`}
    >
      {ok ? "✅" : "❌"} {message}
    </p>
  );
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-4xl font-bold">ShiftPilot</h1>
      <p className="text-lg text-gray-600">
        AI-powered shift and holiday management for teams
      </p>
      <Suspense
        fallback={<p className="text-sm text-gray-500">Checking Supabase…</p>}
      >
        <SupabaseStatus />
      </Suspense>
    </main>
  );
}
