import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Users,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { getCurrentEmployee, type CurrentEmployee } from "@/lib/auth";
import { getEmployee, listEmployees, listTeams } from "@/lib/team-server";
import { listHolidaysBetween } from "@/lib/leave-server";
import {
  getMyShifts,
  getWeekSchedule,
  listTemplates,
  listWarnings,
} from "@/lib/schedule-server";
import {
  addDays,
  COLOR_CLASSES,
  formatHours,
  formatShift,
  isDate,
  mondayOf,
  NO_TEAM,
  relativeDay,
  SHIFT_COLORS,
  weekDays,
  weekLabel,
  type ScheduleDay,
  type SchedulePerson,
} from "@/lib/schedule";
import { swapMarks, swapOn, type Swap, type SwapMark } from "@/lib/swaps";
import { listActiveSwaps } from "@/lib/swaps-server";
import { todayIn } from "@/lib/dates";
import { buttonClasses } from "@/components/button";
import { cn } from "@/lib/utils";
import { ScheduleBoard } from "./schedule-board";
import { DefaultTemplatesButton } from "./default-templates-button";
import { SwapLabel } from "./swaps/swap-label";
import { SwapButton } from "./swaps/swap-panel";

type Props = { searchParams: Promise<{ week?: string; team?: string }> };

// /schedule
//   owner / HR -> plan any team (team picker), and the people without a team
//   manager    -> plan their own team
//   employee   -> their next shifts, and their team's week (read-only)
// Each person has a regular week that repeats; planners change one day, or the
// regular week from a date. Nothing to publish: people always see their schedule.
export default async function SchedulePage({ searchParams }: Props) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");

  await io(); // "today" depends on the current time
  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);
  const params = await searchParams;
  const start = mondayOf(isDate(params.week) ? params.week : today);

  return me.role === "employee" ? (
    <EmployeeSchedule me={me} today={today} start={start} />
  ) : (
    <PlannerSchedule me={me} today={today} start={start} team={params.team} />
  );
}

// ---------- Planner view ----------

async function PlannerSchedule({
  me,
  today,
  start,
  team: teamParam,
}: {
  me: CurrentEmployee;
  today: string;
  start: string;
  team?: string;
}) {
  const companyWide = me.role === "owner" || me.role === "hr";
  const t = await getTranslations("schedule.page");
  const [employees, teams] = await Promise.all([
    listEmployees(),
    companyWide ? listTeams() : Promise.resolve([]),
  ]);

  // Owner and HR aren't scheduled; inactive people neither.
  const plannable = employees.filter(
    (e) =>
      (e.role === "manager" || e.role === "employee") &&
      e.status !== "inactive",
  );
  const self = employees.find((e) => e.id === me.id);
  const options: { key: string; label: string }[] = companyWide
    ? [
        ...teams.map((t) => ({ key: t.id, label: t.name })),
        ...(plannable.some((e) => e.teamId === null)
          ? [{ key: NO_TEAM, label: t("noTeam") }]
          : []),
      ]
    : self?.teamId
      ? [{ key: self.teamId, label: self.teamName ?? t("yourTeam") }]
      : [];
  const selected =
    options.find((o) => o.key === teamParam) ?? options[0] ?? null;

  const href = (week: string, team = selected?.key) =>
    `/schedule?week=${week}${team && companyWide ? `&team=${team}` : ""}`;

  if (!selected) {
    return (
      <Shell>
        <Header />
        <section className="mt-8 rounded-xl border border-line bg-surface p-6">
          <h2 className="font-semibold text-ink">{t("nobodyTitle")}</h2>
          <p className="mt-1 text-sm text-muted">{t("nobodyText")}</p>
          <Link href="/team" className={buttonClasses({ className: "mt-4" })}>
            <Users className="size-4" aria-hidden="true" /> {t("goToTeam")}
          </Link>
        </section>
      </Shell>
    );
  }

  const team = selected.key === NO_TEAM ? null : selected.key;
  const days = weekDays(start);
  const [people, warnings, templates, holidays, swaps] = await Promise.all([
    getWeekSchedule(team, start),
    listWarnings(team, start),
    listTemplates(),
    listHolidaysBetween(start, days[6]),
    listActiveSwaps(),
  ]);

  return (
    <Shell>
      <Header
        intro={
          companyWide
            ? t("introCompany")
            : t("introTeam", { team: selected.label })
        }
        action={
          <div className="flex flex-wrap gap-2">
            <SwapsLink swaps={swaps} />
            <Link
              href="/schedule/templates"
              className={buttonClasses({ variant: "secondary" })}
            >
              <Clock3 className="size-4" aria-hidden="true" /> {t("templates")}
            </Link>
          </div>
        }
      />

      {companyWide && options.length > 1 && (
        <nav aria-label={t("chooseTeam")} className="mt-6 flex flex-wrap gap-2">
          {options.map((o) => (
            <Link
              key={o.key}
              href={href(start, o.key)}
              aria-current={o.key === selected.key ? "page" : undefined}
              className={cn(
                "inline-flex items-center rounded-full border px-3.5 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50",
                o.key === selected.key
                  ? "border-ink bg-ink text-surface"
                  : "border-line bg-surface text-ink hover:border-ink",
              )}
            >
              {o.label}
            </Link>
          ))}
        </nav>
      )}

      <div className="mt-6">
        <WeekNav start={start} today={today} href={href} />
      </div>

      {templates.length === 0 && (
        <section className="mt-6 rounded-xl border border-amber/50 bg-amber/10 p-5">
          <h2 className="font-semibold text-ink">{t("startTitle")}</h2>
          <p className="mt-1 text-sm text-text">
            {t.rich("startText", {
              link: (chunks) => (
                <Link
                  href="/schedule/templates"
                  className="font-medium text-ink underline underline-offset-2"
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <div className="mt-4">
            <DefaultTemplatesButton />
          </div>
        </section>
      )}

      {people.length === 0 ? (
        <p className="mt-6 rounded-xl border border-line bg-surface px-5 py-6 text-sm text-muted">
          {t("nobodyIn", { team: selected.label })}{" "}
          {companyWide && (
            <Link href="/team" className="font-medium text-ink underline">
              {t("addPeople")}
            </Link>
          )}
        </p>
      ) : (
        <ScheduleBoard
          days={days}
          today={today}
          people={people}
          templates={templates}
          holidays={Object.fromEntries(holidays.map((h) => [h.day, h.name]))}
          warnings={warnings}
          swaps={swapMarks(swaps)}
          editable
          meId={me.id}
        />
      )}
      <Legend />
    </Shell>
  );
}

// ---------- Employee view ----------

async function EmployeeSchedule({
  me,
  today,
  start,
}: {
  me: CurrentEmployee;
  today: string;
  start: string;
}) {
  const days = weekDays(start);
  const [self, t, locale] = await Promise.all([
    getEmployee(me.id),
    getTranslations("schedule.page"),
    getLocale(),
  ]);
  const team = self?.teamId ?? null;

  const [upcoming, teamWeek, holidays, swaps] = await Promise.all([
    getMyShifts(today, addDays(today, 13)),
    team ? getWeekSchedule(team, start) : null,
    listHolidaysBetween(start, days[6]),
    listActiveSwaps(),
  ]);
  // Without a team, the week shows only their own row.
  const people: SchedulePerson[] = teamWeek ?? [
    {
      id: me.id,
      name: me.fullName,
      role: "employee",
      contractHours: null,
      days: await getMyShifts(start, days[6]),
    },
  ];
  const href = (week: string) => `/schedule?week=${week}`;
  const marks = swapMarks(swaps);

  return (
    <Shell>
      <Header intro={t("introEmployee")} action={<SwapsLink swaps={swaps} />} />

      <MyShifts
        days={upcoming}
        today={today}
        meId={me.id}
        swaps={marks}
        locale={locale}
      />

      <section aria-labelledby="team-week" className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="team-week" className="font-semibold text-ink">
            {self?.teamName
              ? t("teamThisWeek", { team: self.teamName })
              : t("yourWeek")}
          </h2>
          <WeekNav start={start} today={today} href={href} />
        </div>
        <ScheduleBoard
          days={days}
          today={today}
          people={people}
          templates={[]}
          holidays={Object.fromEntries(holidays.map((h) => [h.day, h.name]))}
          warnings={[]}
          swaps={marks}
          editable={false}
          meId={me.id}
        />
      </section>
    </Shell>
  );
}

// The next 14 days of the person's own shifts, by day.
async function MyShifts({
  days,
  today,
  meId,
  swaps,
  locale,
}: {
  days: Record<string, ScheduleDay>;
  today: string;
  meId: string;
  swaps: SwapMark[];
  locale: Locale;
}) {
  const t = await getTranslations("schedule.page");
  const entries = Object.entries(days).sort(([a], [b]) => a.localeCompare(b));
  const total = entries.reduce(
    (h, [, d]) => h + d.shifts.reduce((x, s) => x + s.hours, 0),
    0,
  );
  const anyShift = entries.some(([, d]) => d.shifts.length > 0);

  return (
    <section
      aria-labelledby="my-shifts"
      className="mt-8 rounded-xl border border-line bg-surface"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id="my-shifts" className="font-semibold text-ink">
          {t("myShifts")}
        </h2>
        <span className="type-condensed text-sm font-semibold text-muted">
          {anyShift
            ? t("next14Hours", { hours: formatHours(total, locale) })
            : t("next14")}
        </span>
      </div>
      {!anyShift ? (
        <p className="px-5 py-6 text-sm text-muted">{t("noShifts")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {entries.map(([day, d]) => {
            const soon = day === today || day === addDays(today, 1);
            return (
              <li
                key={day}
                className={cn(
                  "flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3",
                  day === today && "bg-amber/[0.06]",
                )}
              >
                <span
                  className={cn(
                    "type-condensed w-28 shrink-0 font-semibold",
                    soon ? "text-ink" : "text-muted",
                  )}
                >
                  {relativeDay(day, today, locale)}
                </span>
                <div className="flex flex-1 flex-col gap-1.5">
                  {d.timeOff && (
                    <span className="text-sm text-muted">{d.timeOff}</span>
                  )}
                  {d.holiday && (
                    <span className="text-sm text-muted">
                      {t("holiday", { name: d.holiday })}
                    </span>
                  )}
                  {d.dayOff && (
                    <span className="text-sm text-muted">{t("dayOff")}</span>
                  )}
                  {d.shifts.map((s, i) => {
                    const swap = swapOn(swaps, meId, day, s.start);
                    return (
                      <div
                        key={i}
                        className={cn(
                          "flex flex-wrap items-center gap-x-2 rounded-[4px] border-l-[3px] px-2.5 py-1.5",
                          COLOR_CLASSES[s.color],
                        )}
                      >
                        <span className="type-condensed font-semibold text-ink">
                          {formatShift(s)}
                        </span>
                        {s.templateName && (
                          <span className="text-sm text-text">
                            {s.templateName}
                          </span>
                        )}
                        <span className="text-sm text-muted">
                          {formatHours(s.hours, locale)}
                        </span>
                        <span className="flex-1" />
                        {swap.active && <SwapLabel />}
                        {!swap.asked && (
                          <SwapButton
                            shift={{ day, start: s.start, end: s.end }}
                            several={d.shifts.length > 1}
                          />
                        )}
                      </div>
                    );
                  })}
                  {d.changed && d.note && (
                    <span className="text-sm text-muted">{d.note}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------- Shared pieces ----------

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-8 lg:px-10 lg:py-12">
      {children}
    </div>
  );
}

function Header({
  intro,
  action,
}: {
  intro?: string;
  action?: React.ReactNode;
}) {
  const t = useTranslations("schedule.page");
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="type-display text-3xl">{t("title")}</h1>
        {intro && <p className="mt-2 max-w-2xl text-muted">{intro}</p>}
      </div>
      {action}
    </header>
  );
}

// "Swaps", with how many wait for this person's answer or decision.
function SwapsLink({ swaps }: { swaps: Swap[] }) {
  const t = useTranslations("schedule.page");
  const waiting = swaps.filter(
    (s) => s.can === "answer" || s.can === "decide",
  ).length;
  return (
    <Link
      href="/schedule/swaps"
      className={buttonClasses({ variant: "secondary" })}
    >
      <ArrowLeftRight className="size-4" aria-hidden="true" /> {t("swaps")}
      {waiting > 0 && (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1.5 text-xs font-bold text-on-amber">
          {waiting}
          <span className="sr-only"> {t("waitingForYou")}</span>
        </span>
      )}
    </Link>
  );
}

function WeekNav({
  start,
  today,
  href,
}: {
  start: string;
  today: string;
  href: (week: string) => string;
}) {
  const t = useTranslations("schedule.page");
  const locale = useLocale();
  return (
    <nav aria-label={t("chooseWeek")} className="flex items-center gap-2">
      <Link
        href={href(addDays(start, -7))}
        className={buttonClasses({ variant: "secondary", size: "sm" })}
        aria-label={t("prevWeek")}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Link>
      <h2 className="type-condensed min-w-44 text-center text-xl font-semibold text-ink">
        {weekLabel(start, locale)}
      </h2>
      <Link
        href={href(addDays(start, 7))}
        className={buttonClasses({ variant: "secondary", size: "sm" })}
        aria-label={t("nextWeek")}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
      {start !== mondayOf(today) && (
        <Link
          href={href(mondayOf(today))}
          className="ml-1 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          {t("thisWeek")}
        </Link>
      )}
    </nav>
  );
}

function Legend() {
  const t = useTranslations("schedule");
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
      {SHIFT_COLORS.map((c) => (
        <span key={c} className="flex items-center gap-2">
          <span
            className={cn(
              "inline-block h-3 w-5 rounded-sm border-l-[3px]",
              COLOR_CLASSES[c],
            )}
            aria-hidden="true"
          />
          {t(`colors.${c}`)}
        </span>
      ))}
      <span className="flex items-center gap-2">
        <span className="size-1.5 rounded-full bg-amber" aria-hidden="true" />
        {t("page.changedDay")}
      </span>
      <span className="flex items-center gap-2">
        <span
          className="inline-block h-3 w-5 rounded-sm bg-canvas ring-1 ring-inset ring-line"
          aria-hidden="true"
        />
        {t("page.timeOff")}
      </span>
      <span className="flex items-center gap-2">
        <span
          className="inline-block h-3 w-5 rounded-sm bg-amber/15"
          aria-hidden="true"
        />
        {t("page.publicHoliday")}
      </span>
    </div>
  );
}
