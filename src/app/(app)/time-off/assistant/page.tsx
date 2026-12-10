import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { aiIsConfigured } from "@/lib/ai/model";
import { FullPageChat } from "@/components/assistant/full-page-chat";

// The full-size view of the same conversation as the floating panel.
export default function AssistantPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/time-off"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Time off
      </Link>
      <header className="mt-3">
        <h1 className="type-display text-3xl">ShiftPilot Assistant</h1>
        <p className="mt-2 text-muted">
          It reads your real balance, the team calendar and the company
          handbook. It can prepare a request, but only you can send it.
        </p>
      </header>

      <div className="mt-8">
        {aiIsConfigured() ? (
          <FullPageChat />
        ) : (
          <p className="rounded-xl border border-dashed border-line px-6 py-10 text-center text-muted">
            The assistant isn’t set up yet. Add an AI API key to the server
            settings.
          </p>
        )}
      </div>
    </div>
  );
}
