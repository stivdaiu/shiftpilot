import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CalendarDays,
  Inbox,
  Settings2,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { io } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getCurrentEmployee, type CurrentEmployee } from "@/lib/auth";
import { countPendingApprovals } from "@/lib/leave-server";
import { getCompanySettings } from "@/lib/company-server";
import { todayIn } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { MyTimeOff } from "./my-time-off";
import { TeamView } from "./team-view";

type View = "team" | "mine";

type Role = CurrentEmployee["role"];
const ALL_ROLES: Role[] = ["owner", "hr", "manager", "employee"];

// The pill links under the header. `roles` = who sees each one.
// The names are in the messages: timeOff.page.links.<key>.
const LINKS: {
  href: string;
  key: "types" | "calendar" | "assistant" | "approvals";
  icon: LucideIcon;
  roles: Role[];
}[] = [
  {
    href: "/time-off/types",
    key: "types",
    icon: Settings2,
    roles: ["owner", "hr"],
  },
  {
    href: "/time-off/calendar",
    key: "calendar",
    icon: CalendarDays,
    roles: ALL_ROLES,
  },
  {
    href: "/time-off/assistant",
    key: "assistant",
    icon: Sparkles,
    roles: ALL_ROLES,
  },
  {
    href: "/time-off/approvals",
    key: "approvals",
    icon: Inbox,
    roles: ["owner", "hr", "manager"],
  },
];

// One Time off page, shaped by role:
//   owner    -> Team only (the owner doesn't ask for time off; they mark days off there)
//   HR       -> Team + My time off, opens on Team
//   manager  -> Team (their team) + My time off, opens on My time off
//   employee -> My time off only
export default async function TimeOffPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  const t = await getTranslations("timeOff.page");

  await io(); // "today" depends on the current time
  const today = todayIn(me.company.timezone).toISOString().slice(0, 10);

  const hasTeam = me.role !== "employee";
  const hasMine = me.role !== "owner";
  const asked = (await searchParams).view;
  const view: View = !hasTeam
    ? "mine"
    : !hasMine
      ? "team"
      : asked === "team" || asked === "mine"
        ? asked
        : me.role === "hr"
          ? "team"
          : "mine";
  // A company can leave decisions to HR and the owner; then managers only watch.
  const settings =
    me.role === "manager" ? await getCompanySettings(me.company.id) : null;
  const canDecide =
    me.role !== "manager" || settings?.managersCanApprove !== false;
  const waiting =
    hasTeam && hasMine && canDecide ? await countPendingApprovals(me.id) : 0;

  const intro =
    me.role === "owner"
      ? t("introOwner")
      : hasTeam
        ? t("introTeam")
        : t("intro");

  const links = LINKS.filter((l) => l.roles.includes(me.role));

  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <header>
        <h1 className="type-display text-3xl">{t("title")}</h1>
        <p className="mt-2 text-muted">{intro}</p>
      </header>

      <nav aria-label={t("linksLabel")} className="mt-6 flex flex-wrap gap-2">
        {links.map(({ href, key, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-ink hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
          >
            <Icon className="size-4 text-muted" aria-hidden="true" />
            {t(`links.${key}`)}
          </Link>
        ))}
      </nav>

      {hasTeam && hasMine && (
        <nav
          aria-label={t("viewsLabel")}
          className="mt-6 flex gap-1 border-b border-line"
        >
          <Tab href="/time-off?view=team" active={view === "team"}>
            {t("tabTeam")}
            {waiting > 0 && (
              <span
                className="type-condensed rounded-full bg-amber px-1.5 text-xs font-bold text-on-amber"
                aria-label={t("waiting", { count: waiting })}
              >
                {waiting}
              </span>
            )}
          </Tab>
          <Tab href="/time-off?view=mine" active={view === "mine"}>
            {t("tabMine")}
          </Tab>
        </nav>
      )}

      {view === "team" ? (
        <TeamView me={me} today={today} canDecide={canDecide} />
      ) : (
        <MyTimeOff me={me} today={today} />
      )}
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
