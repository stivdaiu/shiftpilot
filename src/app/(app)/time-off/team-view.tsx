import Link from "next/link";
import { CalendarDays, CalendarHeart, ChevronRight, Inbox } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import {
  getTeamBalances,
  getTeamCalendar,
  listApprovals,
  listMyRequests,
  listUpcomingHolidays,
} from "@/lib/leave-server";
import { formatRange, type ApprovalItem, type TeamBalance } from "@/lib/leave";
import type { CalendarLeave, CalendarPerson } from "@/lib/calendar";
import { teamOrRole } from "@/lib/team";
import { Badge } from "@/components/badge";
import { DecisionForm } from "./approvals/decision-form";
import { CancelButton } from "./cancel-button";
import { UpcomingHolidays } from "./my-time-off";
import { OwnerDaysOffForm } from "./owner-days-off";

const addDays = (day: string, n: number) => {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

type Me = { id: string; role: string };
type Away = {
  person: string;
  team: string | null;
  role: CalendarPerson["role"];
  leave: CalendarLeave;
};

// "Sales", or the role of someone company-wide ("Owner", "HR") in the user's language.
async function teamOrRoleText() {
  const t = await getTranslations("common.roles");
  return (team: string | null, role: CalendarPerson["role"] | null) =>
    teamOrRole(team, role, (r) => t(r));
}

// The "Team" view: who's off, requests waiting for this person, days left per person,
// and (owner) their own days off. Owner/HR see the whole company; a manager sees their team
// (the database functions decide that, not this page).
// `canDecide` is false for managers when the company leaves decisions to HR and the owner.
export async function TeamView({
  me,
  today,
  canDecide = true,
}: {
  me: Me;
  today: string;
  canDecide?: boolean;
}) {
  const [t, locale] = await Promise.all([
    getTranslations("timeOff.team"),
    getLocale(),
  ]);
  const isOwner = me.role === "owner";
  const year = Number(today.slice(0, 4));
  const weekEnd = addDays(today, 7);

  const [waiting, people, balances, holidays, mine] = await Promise.all([
    canDecide ? listApprovals(me.id) : Promise.resolve([]),
    getTeamCalendar(today, addDays(today, 30)),
    getTeamBalances(year).catch(() => []),
    listUpcomingHolidays(today, 4),
    isOwner ? listMyRequests(me.id) : Promise.resolve([]),
  ]);

  // Approved time off in the next 30 days, split into today / this week / later.
  const away: Away[] = people
    .flatMap((p) =>
      p.leaves
        .filter((l) => l.status === "approved")
        .map((leave) => ({
          person: p.name,
          team: p.team,
          role: p.role,
          leave,
        })),
    )
    .sort((a, b) => a.leave.startDate.localeCompare(b.leave.startDate));
  const offToday = away.filter(
    (a) => a.leave.startDate <= today && a.leave.endDate >= today,
  );
  const thisWeek = away.filter(
    (a) => a.leave.startDate > today && a.leave.startDate <= weekEnd,
  );
  const later = away.filter((a) => a.leave.startDate > weekEnd);

  const myDaysOff = mine.filter(
    (r) => r.status === "approved" && r.endDate >= today,
  );

  return (
    <>
      {/* The owner gets a side column for their days off; everyone else uses the full width. */}
      <div
        className={
          isOwner
            ? "mt-6 grid items-start gap-6 lg:grid-cols-[1fr_22rem]"
            : "mt-6 grid gap-6"
        }
      >
        <div className="flex min-w-0 flex-col gap-6">
          {canDecide ? (
            <Waiting items={waiting} locale={locale} />
          ) : (
            <p className="rounded-xl border border-line bg-surface px-5 py-4 text-sm text-muted sm:px-6">
              {t("watchOnly")}
            </p>
          )}

          <Balances balances={balances} />

          {/* Who's off and the next holidays side by side, so the page stays short */}
          <div
            className={
              isOwner
                ? "grid items-start gap-6 xl:grid-cols-2"
                : "grid items-start gap-6 md:grid-cols-2"
            }
          >
            <section
              aria-labelledby="away-heading"
              className="rounded-xl border border-line bg-surface"
            >
              <div className="border-b border-line px-5 py-4 sm:px-6">
                {" "}
                <h2 id="away-heading" className="font-semibold text-ink">
                  {t("whoOff")}
                </h2>
                <Link
                  href="/time-off/calendar"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
                >
                  <CalendarDays className="size-4" aria-hidden="true" />
                  {t("calendar")}
                </Link>
              </div>
              {away.length === 0 ? (
                <p className="px-5 py-6 text-sm text-muted sm:px-6">
                  {t("nobody30")}
                </p>
              ) : (
                <div className="divide-y divide-line">
                  <AwayGroup
                    title={t("today")}
                    people={offToday}
                    empty={t("everyoneIn")}
                    locale={locale}
                  />
                  <AwayGroup
                    title={t("next7")}
                    people={thisWeek}
                    empty={t("nobodyWeek")}
                    locale={locale}
                  />
                  {later.length > 0 && (
                    <AwayGroup
                      title={t("later")}
                      people={later}
                      locale={locale}
                      collapsed
                    />
                  )}
                </div>
              )}
            </section>

            <UpcomingHolidays holidays={holidays} />
          </div>
        </div>

        {isOwner && (
          <aside className="lg:sticky lg:top-6">
            <section
              aria-labelledby="daysoff-heading"
              className="rounded-xl border border-line bg-surface p-5"
            >
              <h2
                id="daysoff-heading"
                className="flex items-center gap-2 font-semibold text-ink"
              >
                <CalendarHeart
                  className="size-4 text-amber"
                  aria-hidden="true"
                />
                {t("myDaysOff")}
              </h2>
              <div className="mt-4">
                <OwnerDaysOffForm today={today} />
              </div>
              {myDaysOff.length > 0 && (
                <ul className="mt-4 divide-y divide-line border-t border-line">
                  {myDaysOff.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="type-condensed font-semibold text-ink">
                          {formatRange(r.startDate, r.endDate, true, locale)}
                        </p>
                        <p className="text-sm text-muted">
                          {t("workingDays", { count: r.days })}
                          {r.note && `, ${r.note}`}
                        </p>
                      </div>
                      {r.startDate > today && <CancelButton requestId={r.id} />}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        )}
      </div>
    </>
  );
}

// Requests waiting for this person, with Approve/Reject right here. The full page has the history.
async function Waiting({
  items,
  locale,
}: {
  items: ApprovalItem[];
  locale: Locale;
}) {
  const t = await getTranslations("timeOff");
  const teamOrRole = await teamOrRoleText();
  const shown = items.slice(0, 3);
  return (
    <section
      aria-labelledby="waiting-heading"
      className="rounded-xl border border-line bg-surface"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <h2
          id="waiting-heading"
          className="flex items-center gap-2 font-semibold text-ink"
        >
          <Inbox className="size-4 text-muted" aria-hidden="true" />
          {t("team.waitingTitle")}
          {items.length > 0 && (
            <span className="type-condensed rounded-full bg-amber px-2 text-sm font-bold text-on-amber">
              {items.length}
            </span>
          )}
        </h2>
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted sm:px-6">
          {t("team.nothingToDecide")}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((r) => (
            <li key={r.id} className="px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-ink">
                  {r.employeeName}
                  {teamOrRole(r.teamName, r.employeeRole) && (
                    <span className="font-normal text-muted">
                      , {teamOrRole(r.teamName, r.employeeRole)}
                    </span>
                  )}
                </p>
                <p className="type-condensed font-semibold text-ink">
                  {formatRange(r.startDate, r.endDate, true, locale)}
                </p>
              </div>
              <p className="mt-0.5 text-sm text-muted">
                {r.daysLeftAfter !== null
                  ? t("typeDaysLeft", {
                      type: r.typeName,
                      count: r.days,
                      left: r.daysLeftAfter,
                    })
                  : t("typeDays", { type: r.typeName, count: r.days })}
              </p>
              {r.note && <p className="mt-1 text-sm text-text">“{r.note}”</p>}
              {r.review ? (
                <p className="mt-2 rounded-md border border-amber/50 bg-amber/10 px-3 py-2 text-sm text-ink">
                  {r.review.comment
                    ? t("reviewAskedWith", { comment: r.review.comment })
                    : t("reviewAsked")}
                </p>
              ) : (
                r.aiNote && (
                  <p className="mt-2 rounded-md border border-line bg-canvas px-3 py-2 text-sm text-text">
                    <span className="font-semibold text-ink">
                      {t("mine.aiPrefix")}{" "}
                    </span>
                    {r.aiNote}
                  </p>
                )
              )}
              {r.overlaps.length > 0 && (
                <p className="mt-1 text-sm text-muted">
                  {t("alsoOff", {
                    names: r.overlaps.map((o) => o.name).join(", "),
                  })}
                </p>
              )}
              <div className="mt-3">
                <DecisionForm
                  requestId={r.id}
                  firstName={r.employeeName.split(" ")[0]}
                />
              </div>
            </li>
          ))}
          {items.length > shown.length && (
            <li className="px-5 py-3 text-sm sm:px-6">
              <Link
                href="/time-off/approvals"
                className="font-semibold text-ink underline underline-offset-2"
              >
                {t("team.moreWaiting", { count: items.length - shown.length })}
              </Link>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

async function AwayGroup({
  title,
  people,
  empty,
  locale,
  collapsed = false,
}: {
  title: string;
  people: Away[];
  empty?: string;
  locale: Locale;
  /** Start folded: just the title and how many people, click to see the list. */
  collapsed?: boolean;
}) {
  const teamOrRole = await teamOrRoleText();
  // Nobody off: one short line instead of a heading plus a sentence.
  if (people.length === 0) {
    return (
      <p className="px-5 py-3 text-sm text-muted sm:px-6">
        <span className="font-semibold">{title}:</span> {empty}
      </p>
    );
  }
  const list = (
    <ul className="mt-2 flex flex-col gap-2">
      {people.map((a) => (
        <li
          key={a.leave.id}
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"
        >
          <span className="text-ink">
            <span className="font-semibold">{a.person}</span>
            {teamOrRole(a.team, a.role) && (
              <span className="text-muted">, {teamOrRole(a.team, a.role)}</span>
            )}
          </span>
          <span className="flex items-center gap-2">
            {a.leave.type && <Badge>{a.leave.type}</Badge>}
            <span className="type-condensed font-semibold text-ink">
              {formatRange(a.leave.startDate, a.leave.endDate, false, locale)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );

  if (collapsed) {
    return (
      <details className="group px-5 py-4 sm:px-6">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-semibold text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-amber [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            aria-hidden="true"
          />
          {title} ({people.length})
        </summary>
        {list}
      </details>
    );
  }

  return (
    <div className="px-5 py-4 sm:px-6">
      <h3 className="text-sm font-semibold text-muted">{title}</h3>
      {list}
    </div>
  );
}

// Days left per person, most first: shows who hasn't taken their holidays yet.
async function Balances({ balances }: { balances: TeamBalance[] }) {
  if (balances.length === 0) return null;
  const t = await getTranslations("timeOff.team");
  const teamOrRole = await teamOrRoleText();
  const sorted = [...balances].sort(
    (a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name),
  );
  const row = (b: TeamBalance) => (
    <li key={b.id} className="border-t border-line px-5 py-3 sm:px-6">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-ink">
          {b.name}
          {teamOrRole(b.team, b.role) && (
            <span className="text-muted">, {teamOrRole(b.team, b.role)}</span>
          )}
        </span>
        <span className="shrink-0 text-muted">
          <span className="type-condensed font-semibold text-ink">
            {b.remaining}
          </span>{" "}
          {t("ofLeft", { total: b.entitlement })}
        </span>
      </div>
      <div
        className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-line/60"
        aria-hidden="true"
      >
        <div
          className="bg-leaf"
          style={{
            width: `${b.entitlement ? (b.used / b.entitlement) * 100 : 0}%`,
          }}
        />
        <div
          className="bg-leaf/40"
          style={{
            width: `${b.entitlement ? (b.pending / b.entitlement) * 100 : 0}%`,
          }}
        />
      </div>
    </li>
  );
  return (
    <section
      aria-labelledby="balances-heading"
      className="rounded-xl border border-line bg-surface"
    >
      <div className="flex items-baseline justify-between gap-3 px-5 py-4 sm:px-6">
        <h2 id="balances-heading" className="font-semibold text-ink">
          {t("balancesTitle")}
        </h2>
        <p className="text-sm text-muted">{t("mostFirst")}</p>
      </div>
      {/* Two columns on wider screens, so a team of 10 fits in 5 short rows */}
      <ul className="grid sm:grid-cols-2">{sorted.slice(0, 10).map(row)}</ul>
      {sorted.length > 10 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-muted hover:text-ink sm:px-6">
            {t("showAll", { count: sorted.length })}
          </summary>
          <ul className="grid sm:grid-cols-2">{sorted.slice(10).map(row)}</ul>
        </details>
      )}
    </section>
  );
}
