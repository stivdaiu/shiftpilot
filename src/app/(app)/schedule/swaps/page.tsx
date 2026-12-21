import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, History } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { listSwaps } from "@/lib/swaps-server";
import { SWAP_STATUS, swapTitle, type Swap } from "@/lib/swaps";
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
        <ArrowLeft className="size-4" aria-hidden="true" /> Schedule
      </Link>
      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-display text-3xl">Swaps</h1>
          <p className="mt-2 text-muted">
            A colleague accepts, then a manager approves. The schedule changes
            only after approval.
          </p>
        </div>
        <Link
          href={history ? "/schedule/swaps" : "/schedule/swaps?history=1"}
          scroll={false}
          className={buttonClasses({ variant: "secondary" })}
        >
          <History className="size-4" aria-hidden="true" />
          {history ? "Hide history" : "History"}
        </Link>
      </header>

      {active.length === 0 && (
        <p className="mt-8 rounded-xl border border-line bg-surface px-5 py-6 text-sm text-muted">
          No swap requests. Use the Swap button on a shift to ask a colleague.
        </p>
      )}
      <SwapList title="Waiting for you" swaps={waiting} showTeam={showTeam} />
      <SwapList title="My requests" swaps={mine} showTeam={showTeam} />
      <SwapList title="Team requests" swaps={others} showTeam={showTeam} />
      {history && (
        <SwapList
          title="History"
          swaps={past}
          showTeam={showTeam}
          readOnly
          empty="No past swaps yet."
        />
      )}
    </div>
  );
}

function SwapList({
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
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// Who answered, or who was asked while nobody has.
function whoLine(s: Swap) {
  if (s.takerName)
    return `${s.status === "declined" ? "Declined" : "Accepted"} by ${s.takerName}`;
  return `Asked: ${s.targetName ?? "anyone in the team"}`;
}

function SwapRow({
  swap: s,
  showTeam,
  readOnly,
}: {
  swap: Swap;
  showTeam: boolean;
  readOnly: boolean;
}) {
  const status = SWAP_STATUS[s.status];
  return (
    <li className="flex flex-col gap-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium text-ink">{swapTitle(s)}</p>
          <p className="mt-0.5 text-sm text-muted">
            {whoLine(s)}
            {showTeam && ` · ${s.teamName}`}
          </p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      {s.note && (
        <p className="break-words text-sm text-text">
          <span className="font-semibold text-ink">Note:</span> {s.note}
        </p>
      )}
      {s.reason && (
        <p className="break-words text-sm text-text">
          <span className="font-semibold text-ink">Reason:</span> {s.reason}
        </p>
      )}
      {!readOnly && s.can === "answer" && <AnswerForm id={s.id} />}
      {!readOnly && s.can === "decide" && <DecideForm id={s.id} />}
      {!readOnly && s.can === "cancel" && <CancelSwapForm id={s.id} />}
    </li>
  );
}
