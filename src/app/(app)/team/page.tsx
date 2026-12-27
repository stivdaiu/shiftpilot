import Link from "next/link";
import { redirect } from "next/navigation";
import { FileSpreadsheet, UserPlus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee } from "@/lib/auth";
import { getCompanySettings } from "@/lib/company-server";
import { listEmployees, listMyTeam, listTeams } from "@/lib/team-server";
import { buttonClasses } from "@/components/button";
import { cn } from "@/lib/utils";
import { TeamTable } from "./team-table";
import { MyTeam } from "./my-team";
import { TeamsSection } from "./teams-section";

type Props = { searchParams: Promise<{ tab?: string; team?: string }> };

// Two tabs for owner/HR: "People" (the list, filtered by team) and "Teams" (add, rename, delete).
export default async function TeamPage({ searchParams }: Props) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");

  // Employees see the people in their own team (read-only).
  if (me.role === "employee") return <MyTeam members={await listMyTeam()} />;

  const canManage = me.role === "owner" || me.role === "hr";
  const { tab: askedTab, team } = await searchParams;
  const tab = canManage && askedTab === "teams" ? "teams" : "people";

  const [employees, settings, teams] = await Promise.all([
    listEmployees(),
    getCompanySettings(me.company.id),
    canManage ? listTeams() : Promise.resolve([]),
  ]);
  const invited = employees.filter((e) => e.status === "invited").length;
  const t = await getTranslations("team.page");

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-display text-3xl">{t("title")}</h1>
          <p className="mt-2 text-muted">
            {t("people", { count: employees.length })}
            {canManage && `, ${t("teams", { count: teams.length })}`}
            {invited > 0 && `, ${t("toJoin", { count: invited })}`}
            {me.role === "manager" && t("managerNote")}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/team/import"
              className={buttonClasses({ variant: "secondary" })}
            >
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              {t("import")}
            </Link>
            <Link href="/team/new" className={buttonClasses()}>
              <UserPlus className="size-4" aria-hidden="true" />
              {t("add")}
            </Link>
          </div>
        )}
      </header>

      {canManage && (
        <nav
          aria-label={t("views")}
          className="mt-6 flex gap-1 border-b border-line"
        >
          <Tab href="/team" active={tab === "people"}>
            {t("tabPeople")}
          </Tab>
          <Tab href="/team?tab=teams" active={tab === "teams"}>
            {t("tabTeams")}
            <span className="rounded-full bg-canvas px-2 text-xs text-muted">
              {teams.length}
            </span>
          </Tab>
        </nav>
      )}

      <div className="mt-6">
        {tab === "teams" ? (
          <TeamsSection teams={teams} />
        ) : (
          // `key` resets the filter when you come from the Teams tab with another team.
          <TeamTable
            key={team ?? "all"}
            employees={employees}
            companyLeaveDays={settings.annualLeaveDays}
            initialTeam={team}
          />
        )}
      </div>
    </div>
  );
}

function Tab({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition",
        active
          ? "border-amber text-ink"
          : "border-transparent text-muted hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}
