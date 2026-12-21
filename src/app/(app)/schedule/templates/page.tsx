import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { listTemplates } from "@/lib/schedule-server";
import {
  COLOR_DOT,
  COLOR_LABELS,
  formatHours,
  formatShift,
  shiftHours,
  type ShiftTemplate,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { DefaultTemplatesButton } from "../default-templates-button";
import {
  AddTemplateForm,
  ArchiveButton,
  EditTemplateForm,
} from "./template-forms";

// Shift types (templates): owner, HR and managers. Company-wide, never deleted:
// archived ones are hidden from the shift panel, old shifts keep them.
export default async function TemplatesPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role === "employee") redirect("/schedule");

  const templates = await listTemplates({ archived: true });
  const active = templates.filter((t) => !t.archived);
  const archived = templates.filter((t) => t.archived);

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/schedule"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Schedule
      </Link>
      <header className="mt-3">
        <h1 className="type-display text-3xl">Shift templates</h1>
        <p className="mt-2 text-muted">
          The shifts you plan most often. Pick one in the schedule instead of
          typing times. Up to 20, shared by every team.
        </p>
      </header>

      {templates.length === 0 && (
        <section className="mt-8 rounded-xl border border-amber/50 bg-amber/10 p-5">
          <h2 className="font-semibold text-ink">
            Start with three common shifts
          </h2>
          <p className="mt-1 text-sm text-text">
            Morning 08:00–16:00, Evening 16:00–24:00 and Night 00:00–08:00. Or
            add your own below.
          </p>
          <div className="mt-4">
            <DefaultTemplatesButton />
          </div>
        </section>
      )}

      <section
        aria-labelledby="add-heading"
        className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="add-heading" className="font-semibold text-ink">
          Add a shift type
        </h2>
        <div className="mt-4">
          <AddTemplateForm />
        </div>
      </section>

      <TemplateList title="In use" templates={active} empty="None yet." />
      {archived.length > 0 && (
        <TemplateList title="Archived" templates={archived} empty="" muted />
      )}
    </div>
  );
}

function TemplateList({
  title,
  templates,
  empty,
  muted,
}: {
  title: string;
  templates: ShiftTemplate[];
  empty: string;
  muted?: boolean;
}) {
  return (
    <section
      aria-label={title}
      className="mt-6 rounded-xl border border-line bg-surface"
    >
      <h2 className="border-b border-line px-5 py-3 font-semibold text-ink">
        {title}{" "}
        <span className="font-normal text-muted">({templates.length})</span>
      </h2>
      {templates.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {templates.map((t) => (
            <li key={t.id} className={cn(muted && "opacity-70")}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3 focus-visible:outline-2 focus-visible:outline-amber">
                  <ChevronRight
                    className="size-4 shrink-0 text-muted transition group-open:rotate-90"
                    aria-hidden="true"
                  />
                  <span
                    className={cn(
                      "size-2.5 shrink-0 rounded-full",
                      COLOR_DOT[t.color],
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">
                      {t.name}
                    </span>
                    <span className="type-condensed text-sm text-muted">
                      {formatShift(t)} ·{" "}
                      {formatHours(shiftHours(t.start, t.end))} ·{" "}
                      {COLOR_LABELS[t.color]}
                    </span>
                  </span>
                  <span className="text-xs text-muted group-open:hidden">
                    Edit
                  </span>
                </summary>
                <div className="flex flex-col gap-4 border-t border-line bg-canvas/50 px-5 py-4">
                  <EditTemplateForm template={t} />
                  <div className="border-t border-line pt-3">
                    <ArchiveButton template={t} />
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
