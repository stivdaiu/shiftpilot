import {
  getYearlyAllowance,
  getBalance,
  listLeaveTypes,
  listMyRequests,
  listUpcomingHolidays,
} from "@/lib/leave-server";
import {
  LEAVE_STATUS_BADGE,
  formatRange,
  plural,
  type Balance,
  type Holiday,
  type LeaveRequest,
} from "@/lib/leave";
import { Badge } from "@/components/badge";
import { RequestForm } from "./request-form";
import { CancelButton } from "./cancel-button";
import { ReviewButton } from "./review-button";

// "My time off": the holiday balance, the request form, and the user's own requests.
// Everyone has this except the owner (who marks days off in the Team view instead).
export async function MyTimeOff({
  me,
  today,
}: {
  me: { id: string; role: string };
  today: string;
}) {
  const [balance, allowance, types, requests, holidays] = await Promise.all([
    getBalance(),
    getYearlyAllowance(me.id),
    listLeaveTypes(),
    listMyRequests(me.id),
    listUpcomingHolidays(today, 5),
  ]);

  // "Open" = waiting, or approved and not over yet. Everything else goes under "Earlier".
  const isOpen = (r: LeaveRequest) =>
    r.status === "pending" || (r.status === "approved" && r.endDate >= today);
  const open = requests.filter(isOpen);
  const past = requests.filter((r) => !isOpen(r));

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="flex flex-col gap-6">
        <BalanceCard balance={balance} allowance={allowance} />

        <section
          aria-labelledby="request-heading"
          className="rounded-xl border border-line bg-surface p-5 sm:p-6"
        >
          <h2 id="request-heading" className="font-semibold text-ink">
            Ask for time off
          </h2>
          <div className="mt-4">
            <RequestForm types={types} today={today} />
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-6">
        <section
          aria-labelledby="mine-heading"
          className="rounded-xl border border-line bg-surface"
        >
          <h2
            id="mine-heading"
            className="border-b border-line px-5 py-4 font-semibold text-ink"
          >
            My requests
          </h2>
          {open.length === 0 && past.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">
              No requests yet. When you send one, you can follow it here.
            </p>
          ) : (
            <>
              <RequestList requests={open} today={today} />
              {past.length > 0 && (
                <details className="border-t border-line">
                  <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-muted hover:text-ink">
                    Earlier ({past.length})
                  </summary>
                  <RequestList requests={past} today={today} />
                </details>
              )}
            </>
          )}
        </section>

        <UpcomingHolidays holidays={holidays} />
      </aside>
    </div>
  );
}

export function UpcomingHolidays({ holidays }: { holidays: Holiday[] }) {
  return (
    <section
      aria-labelledby="holidays-heading"
      className="rounded-xl border border-line bg-surface"
    >
      <h2
        id="holidays-heading"
        className="border-b border-line px-5 py-4 font-semibold text-ink"
      >
        Next public holidays
      </h2>
      {holidays.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted">
          No public holidays added yet.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {holidays.map((h) => (
            <li
              key={h.day}
              className="flex items-baseline justify-between gap-3 px-5 py-3 text-sm"
            >
              <span className="text-ink">{h.name}</span>
              <span className="type-condensed shrink-0 font-semibold text-muted">
                {formatRange(h.day, h.day)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Big "days left" number with a bar: used, waiting for approval, still free.
// Someone who started this year gets only part of their yearly days; the card says why.
function BalanceCard({
  balance,
  allowance,
}: {
  balance: Balance;
  allowance: { fullDays: number; startDate: string | null } | null;
}) {
  const { entitlement, used, pending, remaining, year } = balance;
  const startedThisYear =
    allowance?.startDate?.startsWith(String(year)) &&
    entitlement < allowance.fullDays
      ? allowance
      : null;
  const pct = (n: number) =>
    entitlement > 0 ? `${Math.max(0, (n / entitlement) * 100)}%` : "0%";

  return (
    <section
      aria-labelledby="balance-heading"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <h2 id="balance-heading" className="text-sm font-semibold text-muted">
        Holiday days in {year}
      </h2>
      <p className="mt-2 flex items-baseline gap-3">
        <span className="type-display text-6xl leading-none text-ink">
          {remaining}
        </span>
        <span className="text-lg text-muted">
          of {plural(entitlement, "day")} left
        </span>
      </p>

      <div
        className="mt-5 flex h-3 overflow-hidden rounded-full bg-line/60"
        role="img"
        aria-label={`${used} used, ${pending} waiting for approval, ${remaining} left`}
      >
        <div className="bg-leaf" style={{ width: pct(used) }} />
        <div
          className="bg-leaf/40"
          style={{
            width: pct(pending),
            backgroundImage:
              "repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, var(--surface) 35%, transparent) 4px 8px)",
          }}
        />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <Legend swatch="bg-leaf" label="Used" value={used} />
        <Legend swatch="bg-leaf/40" label="Waiting" value={pending} />
        <Legend swatch="bg-line" label="Left" value={remaining} />
      </dl>

      {startedThisYear && (
        <p className="mt-4 border-t border-line pt-3 text-sm text-muted">
          You started on{" "}
          {formatRange(
            startedThisYear.startDate!,
            startedThisYear.startDate!,
            true,
          )}
          , so this year you get {entitlement} of your{" "}
          {plural(startedThisYear.fullDays, "day")}. From 1 January {year + 1}:
          all {startedThisYear.fullDays}.
        </p>
      )}
    </section>
  );
}

function Legend({
  swatch,
  label,
  value,
}: {
  swatch: string;
  label: string;
  value: number;
}) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-muted">
        <span
          className={`size-2.5 rounded-full ${swatch}`}
          aria-hidden="true"
        />
        {label}
      </dt>
      <dd className="type-condensed mt-0.5 text-xl font-semibold text-ink">
        {value}
      </dd>
    </div>
  );
}

export function RequestList({
  requests,
  today,
}: {
  requests: LeaveRequest[];
  today: string;
}) {
  return (
    <ul className="divide-y divide-line">
      {requests.map((r) => {
        const badge = LEAVE_STATUS_BADGE[r.status];
        const canCancel =
          r.status === "pending" ||
          (r.status === "approved" && r.startDate > today);
        return (
          <li
            key={r.id}
            className="flex items-start justify-between gap-3 px-5 py-4"
          >
            <div className="min-w-0">
              <p className="type-condensed text-base font-semibold text-ink">
                {formatRange(r.startDate, r.endDate, true)}
              </p>
              <p className="mt-0.5 text-sm text-muted">
                {r.typeName}, {plural(r.days, "day")}
              </p>
              {r.decisionNote && (
                <p className="mt-1 text-sm text-text">
                  {r.decidedByAi && (
                    <span className="font-semibold text-ink">
                      ShiftPilot AI:{" "}
                    </span>
                  )}
                  “{r.decisionNote}”
                </p>
              )}
              {r.decidedByAi && r.status === "rejected" && (
                <>
                  <p className="mt-1 text-xs text-muted">
                    This was decided by AI. You can ask a person to review it.
                  </p>
                  <ReviewButton requestId={r.id} />
                </>
              )}
              {r.reviewRequested && r.status === "pending" && (
                <p className="mt-1 text-xs text-muted">
                  A person is reviewing the AI’s decision.
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Badge tone={badge.tone}>{badge.label}</Badge>
              {canCancel && <CancelButton requestId={r.id} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
