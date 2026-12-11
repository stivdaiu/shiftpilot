import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { ArrowLeft } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { listAllLeaveTypes } from "@/lib/leave-server";
import { getAiSettings } from "@/lib/ai-settings";
import { todayIn } from "@/lib/dates";
import { AddLeaveTypeForm, LeaveTypeRow } from "./type-forms";

// Leave types (owner/HR): what people can choose when they ask for time off.
export default async function LeaveTypesPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role !== "owner" && me.role !== "hr") redirect("/time-off");

  await io(); // "this year" depends on today
  const year = Number(todayIn(me.company.timezone).toISOString().slice(0, 4));
  const [types, ai] = await Promise.all([
    listAllLeaveTypes(year),
    getAiSettings(me.company.id),
  ]);
  const aiOn = ai.enabled;
  const visible = types.filter((t) => t.isActive).length;

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/time-off"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Time off
      </Link>
      <header className="mt-3">
        <h1 className="type-display text-3xl">Leave types</h1>
        <p className="mt-2 text-muted">
          What people can choose when they ask for time off. Types can’t be
          deleted, because old requests use them. Hide a type instead: it leaves
          the form, and its history stays.
        </p>
      </header>

      <section
        aria-labelledby="types-heading"
        className="mt-8 rounded-xl border border-line bg-surface"
      >
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 id="types-heading" className="font-semibold text-ink">
            Your leave types
          </h2>
          <p className="text-sm text-muted">
            {visible} shown
            {types.length > visible ? `, ${types.length - visible} hidden` : ""}
          </p>
        </div>
        <ul className="divide-y divide-line">
          {types.map((t, i) => (
            <LeaveTypeRow
              key={t.id}
              type={t}
              aiOn={aiOn}
              first={i === 0}
              last={i === types.length - 1}
            />
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="add-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="add-heading" className="font-semibold text-ink">
          Add a leave type
        </h2>
        <p className="mt-1 text-sm text-muted">
          For example wedding leave, study leave, or a day for moving house.
        </p>
        <div className="mt-4">
          <AddLeaveTypeForm aiOn={aiOn} />
        </div>
      </section>
    </div>
  );
}
