"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/badge";
import { STATUS_TONE, type Employee } from "@/lib/team";

// Filter values: "all", "management" (owner + HR), "none" (not in a team), or a team id.
const ALL = "all";
const MANAGEMENT = "management";
const NONE = "none";

const groupOf = (e: Employee) =>
  e.role === "owner" || e.role === "hr" ? MANAGEMENT : (e.teamId ?? NONE);

// The team list: filter by team, then search. Table on desktop, cards on phones.
export function TeamTable({
  employees,
  companyLeaveDays,
  initialTeam,
}: {
  employees: Employee[];
  companyLeaveDays: number;
  initialTeam?: string; // from /team?team=<id> (the Teams tab links here)
}) {
  const t = useTranslations("team.table");
  const tc = useTranslations("common");
  const ts = useTranslations("team.status");
  // The options, with how many people each has. Teams come from the people in the list.
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  for (const e of employees) {
    const g = groupOf(e);
    counts.set(g, (counts.get(g) ?? 0) + 1);
    if (e.teamId && e.teamName) names.set(e.teamId, e.teamName);
  }
  const teamOptions = [...names].sort((a, b) => a[1].localeCompare(b[1]));
  const showFilter = counts.size > 1;

  const [team, setTeam] = useState(
    initialTeam && (counts.has(initialTeam) || initialTeam === ALL)
      ? initialTeam
      : ALL,
  );
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const inTeam =
    team === ALL ? employees : employees.filter((e) => groupOf(e) === team);
  const shown = q
    ? inTeam.filter((e) =>
        [
          e.fullName,
          e.email,
          e.teamName ?? "",
          e.jobTitle ?? "",
          tc(`roles.${e.role}`),
        ].some((v) => v.toLowerCase().includes(q)),
      )
    : inTeam;
  const label = (n: number | undefined) => ` (${n ?? 0})`;

  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row">
        {showFilter && (
          <label className="sm:w-56">
            <span className="sr-only">{t("showTeam")}</span>
            <select
              value={team}
              onChange={(e) => setTeam(e.target.value)}
              className="h-10 w-full rounded-md border border-line bg-canvas px-3 font-semibold text-ink focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
            >
              <option value={ALL}>
                {t("allTeams")}
                {label(employees.length)}
              </option>
              {counts.has(MANAGEMENT) && (
                <option value={MANAGEMENT}>
                  {t("management")}
                  {label(counts.get(MANAGEMENT))}
                </option>
              )}
              {teamOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                  {label(counts.get(id))}
                </option>
              ))}
              {counts.has(NONE) && (
                <option value={NONE}>
                  {t("noTeam")}
                  {label(counts.get(NONE))}
                </option>
              )}
            </select>
          </label>
        )}
        <label className="relative block flex-1">
          <span className="sr-only">{t("search")}</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            className="h-10 w-full rounded-md border border-line bg-canvas pr-3 pl-9 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
          />
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="p-8 text-center text-muted">
          {q
            ? team === ALL
              ? t("noMatch", { query })
              : t("noMatchTeam", { query })
            : t("emptyTeam")}
        </p>
      ) : (
        <>
          {/* Desktop table */}
          <table className="hidden w-full text-left text-sm md:table">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-4 py-3 font-semibold">
                  {t("name")}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {t("role")}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {t("team")}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  {t("hours")}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  {t("holidayDays")}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {t("status")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((e) => (
                <tr key={e.id} className="group hover:bg-canvas/60">
                  <td className="px-4 py-3">
                    <Link
                      href={`/team/${e.id}`}
                      className="font-semibold text-ink underline-offset-4 group-hover:underline focus-visible:outline-2 focus-visible:outline-amber"
                    >
                      {e.fullName}
                    </Link>
                    <span className="block text-xs text-muted">{e.email}</span>
                  </td>
                  <td className="px-4 py-3 text-text">
                    {tc(`roles.${e.role}`)}
                  </td>
                  <td className="px-4 py-3 text-text">
                    {e.teamName ??
                      (e.role === "owner" || e.role === "hr" ? (
                        <span className="text-muted">{t("companyWide")}</span>
                      ) : (
                        <span className="text-muted">{t("noTeamShort")}</span>
                      ))}
                  </td>
                  <td className="type-condensed px-4 py-3 text-right text-base font-semibold text-ink">
                    {e.contractHours}
                  </td>
                  <td className="type-condensed px-4 py-3 text-right text-base font-semibold text-ink">
                    {e.annualLeaveDays ?? (
                      <span className="text-muted">{companyLeaveDays}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS_TONE[e.status]}>{ts(e.status)}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Phone cards */}
          <ul className="divide-y divide-line md:hidden">
            {shown.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/team/${e.id}`}
                  className="flex items-center justify-between gap-3 p-4 active:bg-canvas"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">
                      {e.fullName}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {tc(`roles.${e.role}`)}
                      {e.teamName
                        ? `, ${e.teamName}`
                        : e.role === "owner" || e.role === "hr"
                          ? `, ${t("companyWideLower")}`
                          : ""}
                    </span>
                  </span>
                  <Badge tone={STATUS_TONE[e.status]}>{ts(e.status)}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
