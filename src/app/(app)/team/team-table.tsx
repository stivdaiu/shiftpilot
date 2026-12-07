"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/badge";
import { ROLE_LABELS, STATUS_BADGE, type Employee } from "@/lib/team";

// The team list with a search box. Table on desktop, cards on phones.
export function TeamTable({
  employees,
  companyLeaveDays,
}: {
  employees: Employee[];
  companyLeaveDays: number;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q
    ? employees.filter((e) =>
        [
          e.fullName,
          e.email,
          e.teamName ?? "",
          e.jobTitle ?? "",
          ROLE_LABELS[e.role],
        ].some((v) => v.toLowerCase().includes(q)),
      )
    : employees;

  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="border-b border-line p-3">
        <label className="relative block">
          <span className="sr-only">Search the team</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, email, team or role"
            className="h-10 w-full rounded-md border border-line bg-canvas pr-3 pl-9 text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
          />
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="p-8 text-center text-muted">No one matches “{query}”.</p>
      ) : (
        <>
          {/* Desktop table */}
          <table className="hidden w-full text-left text-sm md:table">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-4 py-3 font-semibold">
                  Name
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Role
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Team
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Hours/week
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Holiday days
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Status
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
                  <td className="px-4 py-3 text-text">{ROLE_LABELS[e.role]}</td>
                  <td className="px-4 py-3 text-text">
                    {e.teamName ?? <span className="text-muted">None</span>}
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
                    <Badge tone={STATUS_BADGE[e.status].tone}>
                      {STATUS_BADGE[e.status].label}
                    </Badge>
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
                      {ROLE_LABELS[e.role]}
                      {e.teamName ? `, ${e.teamName}` : ""}
                    </span>
                  </span>
                  <Badge tone={STATUS_BADGE[e.status].tone}>
                    {STATUS_BADGE[e.status].label}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
