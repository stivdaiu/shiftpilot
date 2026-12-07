import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { listHolidaysWithId } from "@/lib/leave-server";
import { todayIn } from "@/lib/dates";
import { buttonClasses } from "@/components/button";
import { cn } from "@/lib/utils";
import { AddHolidayForm, RemoveHolidayButton } from "./holiday-forms";

type Props = { searchParams: Promise<{ year?: string }> };

export default async function HolidaysPage({ searchParams }: Props) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role !== "owner" && me.role !== "hr") redirect("/time-off/calendar");

  await io();
  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
  const { year: yearParam } = await searchParams;
  const thisYear = Number(today.slice(0, 4));
  const year = /^\d{4}$/.test(yearParam ?? "") ? Number(yearParam) : thisYear;

  const holidays = await listHolidaysWithId(year);
  const fmt = (day: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      weekday: "short",
      day: "numeric",
      month: "long",
    }).format(new Date(day + "T00:00:00Z"));

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/time-off/calendar"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Team calendar
      </Link>
      <header className="mt-3">
        <h1 className="type-display text-3xl">Public holidays</h1>
        <p className="mt-2 text-muted">
          These days don’t count as holiday days. Bajram dates are announced
          each year, so check them when the government confirms.
        </p>
      </header>

      <section
        aria-labelledby="add-heading"
        className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-6"
      >
        <h2 id="add-heading" className="font-semibold text-ink">
          Add a holiday
        </h2>
        <p className="mt-1 text-sm text-muted">
          For example a company day off, or a day the government adds.
        </p>
        <div className="mt-4">
          <AddHolidayForm />
        </div>
      </section>

      <section
        aria-labelledby="list-heading"
        className="mt-6 rounded-xl border border-line bg-surface"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2
            id="list-heading"
            className="type-condensed text-xl font-semibold text-ink"
          >
            {year}
          </h2>
          <nav aria-label="Choose year" className="flex gap-1">
            <Link
              href={`/time-off/holidays?year=${year - 1}`}
              aria-label="Previous year"
              className={buttonClasses({ variant: "ghost", size: "sm" })}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href={`/time-off/holidays?year=${year + 1}`}
              aria-label="Next year"
              className={buttonClasses({ variant: "ghost", size: "sm" })}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </nav>
        </div>
        {holidays.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">
            No public holidays for {year} yet. Add them above.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {holidays.map((h) => (
              <li
                key={h.id}
                className={cn(
                  "flex items-center justify-between gap-3 px-5 py-2",
                  h.day < today && "opacity-55",
                )}
              >
                <div className="min-w-0">
                  <p className="type-condensed font-semibold text-ink">
                    {fmt(h.day)}
                  </p>
                  <p className="truncate text-sm text-muted">{h.name}</p>
                </div>
                <RemoveHolidayButton holidayId={h.id} name={h.name} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
