import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import {
  ArrowLeft,
  CalendarCog,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { intlLocale } from "@/i18n/locales";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { getTeamCalendar, listHolidaysBetween } from "@/lib/leave-server";
import { isoWeekday, monthFrom, type CalendarPerson } from "@/lib/calendar";
import { formatRange } from "@/lib/leave";
import { COMPANY_WIDE } from "@/lib/team";
import { todayIn } from "@/lib/dates";
import { buttonClasses } from "@/components/button";
import { cn } from "@/lib/utils";

type Props = { searchParams: Promise<{ month?: string }> };

export default async function CalendarPage({ searchParams }: Props) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");

  await io(); // "today" depends on the current time
  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
  const { month: monthParam } = await searchParams;
  const [t, tc, locale] = await Promise.all([
    getTranslations("timeOff.calendar"),
    getTranslations("common"),
    getLocale(),
  ]);
  const month = monthFrom(monthParam, today, locale);

  const [people, holidays, settings] = await Promise.all([
    getTeamCalendar(month.first, month.last),
    listHolidaysBetween(month.first, month.last),
    getCompanySettings(me.company.id),
  ]);

  const holidayByDay = new Map(holidays.map((h) => [h.day, h.name]));
  const isWorkingDay = (day: string) =>
    settings.workingDays.includes(isoWeekday(day)) && !holidayByDay.has(day);
  const canManage = me.role === "owner" || me.role === "hr";

  // Groups: "Management" (owner + HR, company-wide) first, then each team
  // (the database lists its manager first), then people not in a team last.
  const management: CalendarPerson[] = [];
  const byTeam = new Map<string, CalendarPerson[]>();
  const noTeam: CalendarPerson[] = [];
  for (const p of people) {
    if (COMPANY_WIDE.includes(p.role)) management.push(p);
    else if (p.team) byTeam.set(p.team, [...(byTeam.get(p.team) ?? []), p]);
    else noTeam.push(p);
  }
  const groups: [string, CalendarPerson[]][] = [
    [t("management"), management],
    ...byTeam.entries(),
    [byTeam.size === 0 ? t("everyone") : t("noTeam"), noTeam],
  ].filter(([, members]) => members.length > 0) as [string, CalendarPerson[]][];

  // "Elira: Annual leave, 12–16 Aug (waiting)", for a person's day.
  function dayLabel(person: CalendarPerson, day: string) {
    const leave = person.leaves.find(
      (l) => l.startDate <= day && l.endDate >= day,
    );
    if (!leave) return undefined;
    return t(leave.status === "pending" ? "cellWaiting" : "cell", {
      name: person.name,
      type: leave.type ?? t("off"),
      range: formatRange(leave.startDate, leave.endDate, false, locale),
    });
  }

  // How many people are off on each day (for the bottom row).
  const offCount = (day: string) =>
    people.filter((p) =>
      p.leaves.some(
        (l) =>
          l.status === "approved" && l.startDate <= day && l.endDate >= day,
      ),
    ).length;

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/time-off"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {tc("back.timeOff")}
      </Link>

      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-display text-3xl">{t("title")}</h1>
          <p className="mt-2 text-muted">
            {me.role === "owner" || me.role === "hr"
              ? t("introCompany")
              : t("introTeam")}
          </p>
        </div>
        {canManage && (
          <Link
            href="/time-off/holidays"
            className={buttonClasses({ variant: "secondary" })}
          >
            <CalendarCog className="size-4" aria-hidden="true" />{" "}
            {t("holidays")}
          </Link>
        )}
      </header>

      <nav
        aria-label={t("chooseMonth")}
        className="mt-8 flex items-center gap-2"
      >
        <Link
          href={`/time-off/calendar?month=${month.prev}`}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
          aria-label={t("prevMonth")}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Link>
        <h2 className="type-condensed min-w-44 text-center text-2xl font-semibold text-ink">
          {month.label}
        </h2>
        <Link
          href={`/time-off/calendar?month=${month.next}`}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
          aria-label={t("nextMonth")}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
        {month.key !== today.slice(0, 7) && (
          <Link
            href="/time-off/calendar"
            className="ml-2 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            {t("today")}
          </Link>
        )}
      </nav>

      <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[56rem] table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-32 sm:w-44" />
            {month.days.map((d) => (
              <col key={d} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-line">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-surface px-4 py-2 text-left font-semibold text-muted"
              >
                {t("person")}
              </th>
              {month.days.map((d) => {
                const holiday = holidayByDay.get(d);
                return (
                  <th
                    key={d}
                    scope="col"
                    title={holiday}
                    className={cn(
                      "px-0 py-2 text-center font-normal",
                      !isWorkingDay(d) && "bg-canvas",
                      holiday && "bg-amber/15",
                    )}
                  >
                    <span className="block text-[0.65rem] text-muted">
                      {new Intl.DateTimeFormat(intlLocale(locale), {
                        timeZone: "UTC",
                        weekday: "narrow",
                      }).format(new Date(d + "T00:00:00Z"))}
                    </span>
                    <span
                      className={cn(
                        "type-condensed mx-auto mt-0.5 flex size-6 items-center justify-center rounded-full font-semibold text-ink",
                        d === today && "bg-ink text-canvas",
                      )}
                    >
                      {Number(d.slice(8))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>

          {groups.map(([team, members]) => (
            <tbody key={team}>
              <tr>
                <th
                  colSpan={month.days.length + 1}
                  scope="colgroup"
                  className="sticky left-0 bg-surface px-4 pb-1 pt-4 text-left text-xs font-semibold text-muted"
                >
                  {team}
                </th>
              </tr>
              {members.map((p) => (
                <tr key={p.id} className="group">
                  <th
                    scope="row"
                    className={cn(
                      "sticky left-0 z-10 truncate bg-surface px-4 py-1.5 text-left font-medium text-ink group-hover:bg-canvas",
                      p.id === me.id && "font-semibold",
                    )}
                  >
                    {p.name}
                    {p.id === me.id ? (
                      <span className="font-normal text-muted">
                        {" "}
                        {t("you")}
                      </span>
                    ) : (
                      p.role !== "employee" && (
                        <span className="font-normal text-muted">
                          , {tc(`roles.${p.role}`)}
                        </span>
                      )
                    )}
                  </th>
                  {month.days.map((d) => (
                    <DayCell
                      key={d}
                      person={p}
                      day={d}
                      offDay={!isWorkingDay(d)}
                      holiday={holidayByDay.has(d)}
                      label={dayLabel(p, d)}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          ))}

          <tfoot>
            <tr className="border-t border-line">
              <th
                scope="row"
                className="sticky left-0 z-10 bg-surface px-4 py-2 text-left text-xs font-semibold text-muted"
              >
                {t("peopleOff")}
              </th>
              {month.days.map((d) => {
                const n = offCount(d);
                return (
                  <td
                    key={d}
                    className={cn(
                      "type-condensed py-2 text-center text-xs",
                      n ? "font-semibold text-ink" : "text-muted/50",
                    )}
                  >
                    {isWorkingDay(d) ? n || "·" : ""}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
        <LegendItem className="bg-leaf" label={t("approved")} />
        <LegendItem
          className="bg-leaf/35 [background-image:repeating-linear-gradient(135deg,transparent_0_3px,color-mix(in_srgb,var(--surface)_45%,transparent)_3px_6px)]"
          label={t("waiting")}
        />
        <LegendItem className="bg-amber/30" label={t("holiday")} />
        <LegendItem
          className="border border-line bg-canvas"
          label={t("dayOff")}
        />
      </div>

      {holidays.length > 0 && (
        <section aria-labelledby="month-holidays" className="mt-8">
          <h2 id="month-holidays" className="font-semibold text-ink">
            {t("holidaysIn", { month: month.label })}
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {holidays.map((h) => (
              <li
                key={h.day}
                className="rounded-full border border-amber/40 bg-amber/10 px-3 py-1 text-sm text-ink"
              >
                <span className="type-condensed font-semibold">
                  {formatRange(h.day, h.day, false, locale)}
                </span>{" "}
                {h.name}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// One square of the grid. Leave days join into a bar: rounded at the first and last day.
function DayCell({
  person,
  day,
  offDay,
  holiday,
  label,
}: {
  person: CalendarPerson;
  day: string;
  offDay: boolean;
  holiday: boolean;
  label: string | undefined;
}) {
  const leave = person.leaves.find(
    (l) => l.startDate <= day && l.endDate >= day,
  );

  return (
    <td
      className={cn(
        "h-9 px-0 py-1",
        offDay && "bg-canvas",
        holiday && "bg-amber/15",
      )}
      title={label}
    >
      {leave && (
        <span
          className={cn(
            "block h-6",
            leave.status === "approved"
              ? "bg-leaf"
              : "bg-leaf/35 [background-image:repeating-linear-gradient(135deg,transparent_0_3px,color-mix(in_srgb,var(--surface)_45%,transparent)_3px_6px)]",
            leave.startDate === day && "ml-0.5 rounded-l-md",
            leave.endDate === day && "mr-0.5 rounded-r-md",
            offDay && "opacity-40",
          )}
        >
          <span className="sr-only">{label}</span>
        </span>
      )}
    </td>
  );
}

function LegendItem({
  className,
  label,
}: {
  className: string;
  label: string;
}) {
  return (
    <span className="flex items-center gap-2">
      <span
        className={cn("inline-block h-3 w-5 rounded-sm", className)}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}
