import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, History } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { getCurrentEmployee } from "@/lib/auth";
import { listSwaps } from "@/lib/swaps-server";
import { shiftLabel, SWAP_STATUS_TONE, type Swap } from "@/lib/swaps";
import { Badge } from "@/components/badge";
import { buttonClasses } from "@/components/button";
import { AnswerForm, CancelSwapForm, DecideForm } from "./swap-forms";

type Props = { searchParams: Promise<{ history?: string }> };

// /schedule/swaps: what waits for me, my own requests, and the others I can see.
// ?history=1 adds the closed and past ones.
export default async function SwapsPage({ searchParams }: Props) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  const history = (await searchParams).history === "1";
  const t = await getTranslations("swaps.page");

  const [active, all] = await Promise.all([
    listSwaps(),
    history ? listSwaps({ closed: true }) : [],
  ]);
  const activeIds = new Set(active.map((s) => s.id));
  const past = all.filter((s) => !activeIds.has(s.id)).reverse(); // latest day first

  const waiting = active.filter(
    (s) => s.can === "answer" || s.can === "decide",
  );
  const mine = active.filter((s) => s.can === "cancel");
  const others = active.filter((s) => s.can === null);
  // Owner and HR see every team, so each row says which one.
  const showTeam = me.role === "owner" || me.role === "hr";

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 lg:px-10 lg:py-12">
      <Link
        href="/schedule"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {t("back")}
      </Link>
      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-display text-3xl">{t("title")}</h1>
          <p className="mt-2 text-muted">{t("intro")}</p>
        </div>
        <Link
          href={history ? "/schedule/swaps" : "/schedule/swaps?history=1"}
          scroll={false}
          className={buttonClasses({ variant: "secondary" })}
        >
          <History className="size-4" aria-hidden="true" />
          {history ? t("hideHistory") : t("history")}
        </Link>
      </header>

      {active.length === 0 && (
        <p className="mt-8 rounded-xl border border-line bg-surface px-5 py-6 text-sm text-muted">
          {t("empty")}
        </p>
      )}
      <SwapList title={t("waiting")} swaps={waiting} showTeam={showTeam} />
      <SwapList title={t("mine")} swaps={mine} showTeam={showTeam} />
      <SwapList title={t("team")} swaps={others} showTeam={showTeam} />
      {history && (
        <SwapList
          title={t("history")}
          swaps={past}
          showTeam={showTeam}
          readOnly
          empty={t("noHistory")}
        />
      )}
    </div>
  );
}

async function SwapList({
  title,
  swaps,
  showTeam,
  readOnly = false,
  empty,
}: {
  title: string;
  swaps: Swap[];
  showTeam: boolean;
  readOnly?: boolean;
  empty?: string; // without it, an empty list isn't shown
}) {
  if (swaps.length === 0 && !empty) return null;
  const locale = await getLocale();
  return (
    <section className="mt-8">
      <h2 className="font-semibold text-ink">
        {title}
        {swaps.length > 0 && (
          <span className="font-normal text-muted"> ({swaps.length})</span>
        )}
      </h2>
      {swaps.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
          {swaps.map((s) => (
            <SwapRow
              key={s.id}
              swap={s}
              showTeam={showTeam}
              readOnly={readOnly}
              locale={locale}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

async function SwapRow({
  swap: s,
  showTeam,
  readOnly,
  locale,
}: {
  swap: Swap;
  showTeam: boolean;
  readOnly: boolean;
  locale: Locale;
}) {
  const t = await getTranslations("swaps");
  // "Elira gives away Tue 12 Jan, 08:00–16:00"
  // "Elira ↔ Marco: Wed 13 Jan, 08:00–16:00 for Thu 14 Jan, 16:00–24:00"
  const title = s.theirs
    ? t("row.swap", {
        from: s.requesterName,
        to: s.targetName ?? "",
        mine: shiftLabel(s.shift, locale),
        theirs: shiftLabel(s.theirs, locale),
      })
    : t("row.giveAway", {
        from: s.requesterName,
        shift: shiftLabel(s.shift, locale),
      });
  // Who answered, or who was asked while nobody has.
  const who = s.takerName
    ? t(s.status === "declined" ? "row.declinedBy" : "row.acceptedBy", {
        name: s.takerName,
      })
    : t("row.asked", { name: s.targetName ?? t("row.anyone") });
  return (
    <li className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium text-ink">{title}</p>
          <p className="mt-0.5 text-sm text-muted">
            {who}
            {showTeam && ` · ${s.teamName}`}
          </p>
        </div>
        <Badge tone={SWAP_STATUS_TONE[s.status]}>
          {t(`status.${s.status}`)}
        </Badge>
      </div>
      {s.note && (
        <p className="break-words text-sm text-text">
          <span className="font-semibold text-ink">{t("row.note")}</span>{" "}
          {s.note}
        </p>
      )}
      {s.reason && (
        <p className="break-words text-sm text-text">
          <span className="font-semibold text-ink">{t("row.reason")}</span>{" "}
          {s.reason}
        </p>
      )}
      {!readOnly && s.can === "answer" && <AnswerForm id={s.id} />}
      {!readOnly && s.can === "decide" && <DecideForm id={s.id} />}
      {!readOnly && s.can === "cancel" && <CancelSwapForm id={s.id} />}
    </li>
  );
}
