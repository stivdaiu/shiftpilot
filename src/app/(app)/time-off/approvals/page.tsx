import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Sparkles, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { listApprovals, listRecentlyDecided } from "@/lib/leave-server";
import { teamOrRole } from "@/lib/team";
import {
  LEAVE_STATUS_TONE,
  formatRange,
  peakOffTogether,
  type ApprovalItem,
} from "@/lib/leave";
import { Badge } from "@/components/badge";
import { DecisionForm } from "./decision-form";
import { ChangeAiDecision } from "./change-ai-decision";

export default async function ApprovalsPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  if (me.role === "employee") redirect("/time-off");
  // When the company leaves decisions to HR and the owner, managers only see their team.
  if (me.role === "manager") {
    const settings = await getCompanySettings(me.company.id);
    if (settings.managersCanApprove === false) redirect("/time-off?view=team");
  }

  const [waiting, decided] = await Promise.all([
    listApprovals(me.id),
    listRecentlyDecided(me.id),
  ]);
  const [t, locale] = await Promise.all([
    getTranslations("timeOff"),
    getLocale(),
  ]);

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/time-off"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {t("page.title")}
      </Link>
      <header className="mt-3">
        <h1 className="type-display text-3xl">{t("approvals.title")}</h1>
        <p className="mt-2 text-muted">
          {waiting.length === 0
            ? t("approvals.nothing")
            : me.role === "manager"
              ? t("approvals.waitingTeam", { count: waiting.length })
              : t("approvals.waiting", { count: waiting.length })}
        </p>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section
          aria-label={t("approvals.waitingLabel")}
          className="flex flex-col gap-4"
        >
          {waiting.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center text-muted">
              {t("approvals.allCaughtUp")}
            </div>
          ) : (
            waiting.map((item) => (
              <ApprovalCard key={item.id} item={item} locale={locale} />
            ))
          )}
        </section>

        <aside
          aria-labelledby="decided-heading"
          className="h-fit rounded-xl border border-line bg-surface"
        >
          <h2
            id="decided-heading"
            className="border-b border-line px-5 py-4 font-semibold text-ink"
          >
            {t("approvals.recent")}
          </h2>
          {decided.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">
              {t("approvals.recentEmpty")}
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {decided.map((d) => (
                <li key={d.id} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-ink">{d.employeeName}</p>
                      <p className="type-condensed text-muted">
                        {formatRange(d.startDate, d.endDate, true, locale)},{" "}
                        {t("days", { count: d.days })}
                      </p>
                    </div>
                    <Badge tone={LEAVE_STATUS_TONE[d.status]}>
                      {t(`status.${d.status}`)}
                    </Badge>
                  </div>
                  {d.decidedByAi && (
                    <div className="mt-2 rounded-md bg-canvas px-3 py-2 text-xs text-text">
                      <p className="flex items-center gap-1 font-semibold text-ink">
                        <Sparkles
                          className="size-3 text-amber"
                          aria-hidden="true"
                        />{" "}
                        {t("approvals.decidedByAi")}
                      </p>
                      {d.decisionNote && (
                        <p className="mt-0.5">{d.decisionNote}</p>
                      )}
                      <ChangeAiDecision
                        requestId={d.id}
                        approved={d.status === "approved"}
                      />
                    </div>
                  )}
                  {!d.decidedByAi &&
                    d.aiStatus &&
                    d.aiStatus !== "escalated" && (
                      <p className="mt-1 text-xs text-muted">
                        {t("approvals.changedByPerson", {
                          status: d.aiStatus,
                        })}
                      </p>
                    )}
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

async function ApprovalCard({
  item,
  locale,
}: {
  item: ApprovalItem;
  locale: Locale;
}) {
  const t = await getTranslations("timeOff");
  const roles = await getTranslations("common.roles");
  const role = teamOrRole(null, item.employeeRole, (r) => roles(r));
  const firstName = item.employeeName.split(" ")[0];
  const offTogether = peakOffTogether(item); // most people off on the same day, this person included
  const crowded = item.teamSize > 0 && offTogether / item.teamSize >= 0.5;

  return (
    <article className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ink">
            {item.employeeName}
            {item.teamName ? (
              <span className="font-normal text-muted">
                {" "}
                {t("approvals.inTeam", { team: item.teamName })}
              </span>
            ) : (
              // Owner and HR aren't in a team: show their role instead.
              role && <span className="font-normal text-muted">, {role}</span>
            )}
          </h2>
          <p className="type-condensed mt-1 text-2xl font-semibold text-ink">
            {formatRange(item.startDate, item.endDate, true, locale)}
          </p>
          <p className="mt-0.5 text-sm text-muted">
            {t("typeWorkingDays", { type: item.typeName, count: item.days })}
          </p>
        </div>
        {item.daysLeftAfter !== null && (
          <p className="text-right text-sm text-muted">
            <span className="type-condensed block text-2xl font-semibold text-ink">
              {item.daysLeftAfter}
            </span>
            {t("approvals.leftAfter", { count: item.daysLeftAfter })}
          </p>
        )}
      </div>

      {item.note && (
        <p className="mt-3 border-l-2 border-line pl-3 text-sm text-text">
          {item.note}
        </p>
      )}

      {item.aiNote && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-canvas px-3 py-2 text-sm text-text">
          <Sparkles
            className="mt-0.5 size-4 shrink-0 text-amber"
            aria-hidden="true"
          />
          <span>
            <strong className="font-semibold text-ink">
              {t("approvals.aiPassed")}
            </strong>{" "}
            {item.aiNote}
          </span>
        </p>
      )}
      {item.review && (
        <div className="mt-3 rounded-lg border border-amber/50 bg-amber/10 px-3 py-2 text-sm text-text">
          <p className="font-semibold text-ink">
            {t("approvals.reviewAsked", { name: firstName })}
          </p>
          {item.review.aiReason && (
            <p className="mt-1">
              {t("approvals.aiReason", { reason: item.review.aiReason })}
            </p>
          )}
          {item.review.comment && (
            <p className="mt-1">
              {firstName}: “{item.review.comment}”
            </p>
          )}
        </div>
      )}

      {item.overlaps.length > 0 && (
        <div
          className={
            crowded
              ? "mt-4 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm"
              : "mt-4 rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-sm"
          }
        >
          <p className="flex items-center gap-2 font-semibold text-ink">
            <Users className="size-4" aria-hidden="true" />
            {item.teamSize > 0
              ? t("approvals.offTogether", {
                  count: offTogether,
                  size: item.teamSize,
                  team: item.teamName ?? "",
                })
              : t("approvals.othersOff", { team: item.teamName ?? "" })}
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-text">
            {item.overlaps.map((o, i) => (
              <li key={i}>
                {o.name}: {formatRange(o.startDate, o.endDate, false, locale)}{" "}
                <span className="text-muted">
                  (
                  {o.status === "approved"
                    ? t("approvals.overlapApproved")
                    : t("approvals.overlapWaiting")}
                  )
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 border-t border-line pt-5">
        <DecisionForm requestId={item.id} firstName={firstName} />
      </div>
    </article>
  );
}
