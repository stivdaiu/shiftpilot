import Link from "next/link";
import { getTranslations } from "next-intl/server";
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
export async function MyTeam({ members }: { members: TeamMember[] }) {
  const [t, tc] = await Promise.all([
    getTranslations("team.mine"),
    getTranslations("common"),
  ]);
  const teamName = members.find((m) => m.isMe)?.teamName ?? null;
  const colleagues = members.filter((m) => !m.isMe);
  const offToday = colleagues.filter((m) => m.offToday).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <header>
        <h1 className="type-display text-3xl">
          {teamName ? t("titleWith", { team: teamName }) : t("title")}
        </h1>
        <p className="mt-2 text-muted">
          {!teamName
            ? t("noTeam")
            : offToday > 0
              ? t("summaryOff", { count: members.length, off: offToday })
              : t("summary", { count: members.length })}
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
                    ? "bg-panel text-amber"
                    : "bg-amber/20 text-ink",
                )}
              >
                {initials(m.fullName)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">
                  {m.fullName}
                  {m.isMe && (
                    <span className="font-normal text-muted"> {t("you")}</span>
                  )}
                </p>
                <p className="truncate text-sm text-muted">
                  {m.jobTitle ?? tc(`roles.${m.role}`)}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {m.role === "manager" && (
                    <Badge tone="amber">{tc("roles.manager")}</Badge>
                  )}
                  {m.offToday && <Badge tone="leaf">{t("offToday")}</Badge>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-8 text-sm text-muted">
        {t.rich("footer", {
          calendar: (chunks) => (
            <Link
              href="/time-off/calendar"
              className="font-semibold text-ink underline underline-offset-4 hover:text-muted"
            >
              {chunks}
            </Link>
          ),
          settings: (chunks) => (
            <Link
              href="/settings"
              className="font-semibold text-ink underline underline-offset-4 hover:text-muted"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
