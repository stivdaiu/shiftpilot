import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-5xl font-bold">ShiftPilot</h1>
      <p className="max-w-md text-lg text-gray-600">
        AI-powered shift and holiday management for teams.
      </p>
      <div className="flex gap-3">
        <Link
          href="/signup"
          className="rounded-lg bg-black px-5 py-2 font-medium text-white hover:bg-gray-800"
        >
          Get started
        </Link>
        <Link
          href="/login"
          className="rounded-lg border px-5 py-2 font-medium hover:bg-gray-50"
        >
          Log in
        </Link>
      </div>
    </main>
  );
}
