import Link from "next/link";
import { ROLE_LABELS } from "@/lib/team";
import type { TeamMember } from "@/lib/team-server";
import { Badge } from "@/components/badge";
import { cn } from "@/lib/utils";

const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

// What an employee sees on the Team page: the people they work with. Read-only.
export function MyTeam({ members }: { members: TeamMember[] }) {
  const teamName = members.find((m) => m.isMe)?.teamName ?? null;
  const colleagues = members.filter((m) => !m.isMe);
  const offToday = colleagues.filter((m) => m.offToday).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <header>
        <h1 className="type-display text-3xl">
          {teamName ? `Your team: ${teamName}` : "Your team"}
        </h1>
        <p className="mt-2 text-muted">
          {!teamName
            ? "You’re not in a team yet. HR can add you to one."
            : `${members.length} ${members.length === 1 ? "person" : "people"}${offToday > 0 ? `, ${offToday} off today` : ""}.`}
        </p>
      </header>

      {teamName && (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((m) => (
            <li
              key={m.id}
              className={cn(
                "flex items-center gap-4 rounded-xl border bg-surface p-4",
                m.isMe ? "border-amber/50" : "border-line",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-12 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                  m.role === "manager"
                    ? "bg-[#16223a] text-amber"
                    : "bg-amber/20 text-ink",
                )}
              >
                {initials(m.fullName)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">
                  {m.fullName}
                  {m.isMe && (
                    <span className="font-normal text-muted"> (you)</span>
                  )}
                </p>
                <p className="truncate text-sm text-muted">
                  {m.jobTitle ?? ROLE_LABELS[m.role]}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {m.role === "manager" && <Badge tone="amber">Manager</Badge>}
                  {m.offToday && <Badge tone="leaf">Off today</Badge>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-8 text-sm text-muted">
        See who is off on other days in the{" "}
        <Link
          href="/time-off/calendar"
          className="font-semibold text-ink underline underline-offset-4 hover:text-muted"
        >
          team calendar
        </Link>
        . To change your own details, go to{" "}
        <Link
          href="/settings"
          className="font-semibold text-ink underline underline-offset-4 hover:text-muted"
        >
          Settings
        </Link>
        .
      </p>
    </div>
  );
}
