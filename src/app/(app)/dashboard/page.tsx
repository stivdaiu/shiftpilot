import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { CalendarClock, Check } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { getCurrentEmployee } from "@/lib/auth";
import { countEmployees } from "@/lib/team-server";
import { getBalance } from "@/lib/leave-server";
import { getMyShifts, getNextShift } from "@/lib/schedule-server";
import {
  addDays,
  COLOR_DOT,
  formatHours,
  formatShift,
  relativeDay,
  type ScheduleDay,
} from "@/lib/schedule";
import { swapMarks, swapOn, type SwapMark } from "@/lib/swaps";
import { listActiveSwaps } from "@/lib/swaps-server";
import { aiIsConfigured } from "@/lib/ai/model";
import { AssistantCard } from "@/components/assistant/assistant-card";
import { formatDay, hourIn, timeIn, todayIn, weekOf } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { SwapLabel } from "../schedule/swaps/swap-label";
import { SwapButton } from "../schedule/swaps/swap-panel";

// The texts are in the messages: dashboard.setup.<key>.
const SETUP = [
  { key: "company", href: null },
  { key: "team", href: "/team" },
  { key: "shifts", href: null },
  { key: "publish", href: null },
] as const;

// The greeting for the hour now, in the company's time zone.
function greeting(hour: number) {
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

export default async function DashboardPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");
  if (!employee.company.onboarded) redirect("/onboarding/settings");

  const [t, locale] = await Promise.all([
    getTranslations("dashboard"),
    getLocale(),
  ]);
  const canManage = employee.role === "owner" || employee.role === "hr";
  // Steps done so far: the company exists, and the team counts once someone else is added.
  const doneSteps = canManage && (await countEmployees()) > 1 ? 2 : 1;

  await io(); // the dates below use the current time, so compute them per request
  const tz = employee.company.timezone;
  const today = todayIn(tz);
  const week = weekOf(today);
  const firstName = employee.fullName.split(" ")[0];
  // The owner has no holiday balance (they mark days off instead).
  const isOwner = employee.role === "owner";
  const balance = isOwner ? null : await getBalance().catch(() => null);
  // Owner and HR aren't scheduled, so only managers and staff have a next shift.
  const todayIso = today.toISOString().slice(0, 10);
  const [nextShift, myDays, swaps] = canManage
    ? [null, null, []]
    : await Promise.all([
        getNextShift(todayIso, timeIn(tz)).catch(() => null),
        getMyShifts(todayIso, addDays(todayIso, 6)).catch(() => null),
        listActiveSwaps(),
      ]);
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <header>
        <p className="type-condensed text-lg font-semibold text-muted">
          {formatDay(
            today,
            { weekday: "long", day: "numeric", month: "long" },
            locale,
          )}
        </p>
        <h1 className="type-display mt-1 text-3xl sm:text-4xl">
          {t(`greeting.${greeting(hourIn(tz))}`, { name: firstName })}
        </h1>
      </header>
      {/* A column, so "My shifts" can move to the top on phones */}
      <div className="flex flex-col">
        {myDays && (
          <MyShiftsCard
            days={myDays}
            today={todayIso}
            meId={employee.id}
            swaps={swapMarks(swaps)}
            locale={locale}
          />
        )}
        {aiIsConfigured() && (
          <div className="mt-8">
            <AssistantCard
              daysLeft={balance?.remaining ?? null}
              year={balance?.year ?? today.getUTCFullYear()}
              role={employee.role}
            />
          </div>
        )}

        {nextShift && (
          <Link
            href={`/schedule?week=${nextShift.day}`}
            className="mt-8 flex items-center gap-4 rounded-xl border border-line bg-surface p-5 transition hover:border-ink focus-visible:outline-2 focus-visible:outline-amber"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-night/15 text-night">
              <CalendarClock className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm text-muted">{t("nextShift")}</span>
              <span className="type-condensed block text-xl font-semibold text-ink">
                {relativeDay(nextShift.day, todayIso, locale)},{" "}
                {formatShift(nextShift)}
                {nextShift.templateName && `, ${nextShift.templateName}`}
              </span>
            </span>
          </Link>
        )}

        <section
          aria-labelledby="week-heading"
          className="mt-10 rounded-xl border border-line bg-surface"
        >
          <div className="flex items-baseline justify-between border-b border-line px-5 py-4">
            <h2 id="week-heading" className="font-semibold text-ink">
              {t("thisWeek")}
            </h2>
            <span className="type-condensed text-sm font-semibold text-muted">
              {t("weekRange", {
                start: formatDay(
                  week[0],
                  { day: "numeric", month: "short" },
                  locale,
                ),
                end: formatDay(
                  week[6],
                  { day: "numeric", month: "short" },
                  locale,
                ),
              })}
            </span>
          </div>
          <ol className="grid grid-cols-7 divide-x divide-line">
            {week.map((day) => {
              const isToday = day.getTime() === today.getTime();
              return (
                <li
                  key={day.toISOString()}
                  className={cn(
                    "px-2 py-4 text-center",
                    isToday && "bg-amber/10",
                  )}
                >
                  <span className="block text-xs text-muted">
                    {formatDay(day, { weekday: "short" }, locale)}
                  </span>
                  <span
                    className={cn(
                      "type-condensed mx-auto mt-1 flex size-9 items-center justify-center rounded-full text-xl font-bold",
                      isToday ? "bg-ink text-surface" : "text-ink",
                    )}
                  >
                    {formatDay(day, { day: "numeric" }, locale)}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="border-t border-line px-5 py-4 text-sm text-muted">
            {t("noShiftsYet")}
          </p>
        </section>

        {canManage && (
          <section aria-labelledby="setup-heading" className="mt-8">
            <h2 id="setup-heading" className="font-semibold text-ink">
              {t("getReady", { company: employee.company.name })}
            </h2>
            <ol className="mt-4 grid gap-3 sm:grid-cols-2">
              {SETUP.map((step, i) => {
                const done = i < doneSteps;
                const next = i === doneSteps;
                return (
                  <li
                    key={step.key}
                    className={cn(
                      "flex gap-4 rounded-xl border bg-surface p-4",
                      next ? "border-ink" : "border-line",
                    )}
                  >
                    <span
                      className={cn(
                        "type-condensed flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                        done
                          ? "bg-leaf text-surface"
                          : next
                            ? "bg-ink text-surface"
                            : "bg-canvas text-muted",
                      )}
                    >
                      {done ? (
                        <Check className="size-4" aria-label={t("done")} />
                      ) : (
                        i + 1
                      )}
                    </span>
                    <div>
                      <h3
                        className={cn(
                          "font-semibold",
                          done
                            ? "text-muted line-through decoration-1"
                            : "text-ink",
                        )}
                      >
                        {step.href && !done ? (
                          <Link
                            href={step.href}
                            className="underline-offset-4 hover:underline"
                          >
                            {t(`setup.${step.key}.title`)}
                          </Link>
                        ) : (
                          t(`setup.${step.key}.title`)
                        )}
                      </h3>
                      <p className="mt-0.5 text-sm text-muted">
                        {t(`setup.${step.key}.text`)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}

// The person's next 7 days. On phones it's the first card on the page.
async function MyShiftsCard({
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
  const t = await getTranslations("dashboard");
  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const total = dates.reduce(
    (h, d) => h + (days[d]?.shifts.reduce((x, s) => x + s.hours, 0) ?? 0),
    0,
  );
  const anyShift = dates.some((d) => (days[d]?.shifts.length ?? 0) > 0);

  return (
    <section
      aria-labelledby="my-shifts-heading"
      className="order-first mt-8 rounded-xl border border-line bg-surface lg:order-none"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id="my-shifts-heading" className="font-semibold text-ink">
          {t("myShifts")}
        </h2>
        {anyShift && (
          <span className="type-condensed text-sm font-semibold text-muted">
            {t("next7", { hours: formatHours(total, locale) })}
          </span>
        )}
      </div>
      {anyShift ? (
        <ul className="divide-y divide-line">
          {dates.map((d) => {
            const day = days[d];
            return (
              <li
                key={d}
                className={cn(
                  "flex gap-4 px-5 py-2.5 text-sm",
                  d === today && "bg-amber/[0.06]",
                )}
              >
                <span
                  className={cn(
                    "type-condensed w-24 shrink-0 font-semibold",
                    d === today || d === addDays(today, 1)
                      ? "text-ink"
                      : "text-muted",
                  )}
                >
                  {relativeDay(d, today, locale)}
                </span>
                <div className="flex flex-1 flex-col gap-0.5">
                  {day?.timeOff ? (
                    <span className="text-muted">{day.timeOff}</span>
                  ) : day?.holiday ? (
                    <span className="text-muted">
                      {t("holiday", { name: day.holiday })}
                    </span>
                  ) : day?.shifts.length ? (
                    day.shifts.map((s, i) => {
                      const swap = swapOn(swaps, meId, d, s.start);
                      return (
                        <div
                          key={i}
                          className="flex flex-wrap items-center gap-x-2"
                        >
                          <span
                            className={cn(
                              "size-2 shrink-0 rounded-full",
                              COLOR_DOT[s.color],
                            )}
                            aria-hidden="true"
                          />
                          <span className="type-condensed font-semibold text-ink">
                            {formatShift(s)}
                          </span>
                          {s.templateName && (
                            <span className="text-text">{s.templateName}</span>
                          )}
                          <span className="flex-1" />
                          {swap.active && <SwapLabel />}
                          {!swap.asked && (
                            <SwapButton
                              shift={{ day: d, start: s.start, end: s.end }}
                              several={day.shifts.length > 1}
                            />
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <span className="text-muted">{t("dayOff")}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-5 py-6 text-sm text-muted">{t("noShiftsForYou")}</p>
      )}
      <div className="border-t border-line px-5 py-3">
        <Link
          href="/schedule"
          className="text-sm font-semibold text-ink underline-offset-4 hover:underline"
        >
          {t("seeSchedule")}
        </Link>
      </div>
    </section>
  );
}
