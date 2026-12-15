import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { Check } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { countEmployees } from "@/lib/team-server";
import { getBalance } from "@/lib/leave-server";
import { aiIsConfigured } from "@/lib/ai/model";
import { AssistantCard } from "@/components/assistant/assistant-card";
import { formatDay, hourIn, todayIn, weekOf } from "@/lib/dates";
import { cn } from "@/lib/utils";

const SETUP = [
  { title: "Create your company", text: "Done. You're the owner.", href: null },
  {
    title: "Add your team",
    text: "Add people and send them an invite link.",
    href: "/team",
  },
  {
    title: "Set your shift times",
    text: "Morning, evening, night, or your own.",
    href: null,
  },
  {
    title: "Publish your first week",
    text: "Your team sees their shifts on their phone.",
    href: null,
  },
];

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/onboarding");
  if (!employee.company.onboarded) redirect("/onboarding/settings");

  const canManage = employee.role === "owner" || employee.role === "hr";
  // Steps done so far: the company exists, and the team counts once someone else is added.
  const doneSteps = canManage && (await countEmployees()) > 1 ? 2 : 1;

  await io(); // the dates below use the current time, so compute them per request
  const tz = employee.company.timezone;
  const today = todayIn(tz);
  const week = weekOf(today);
  const firstName = employee.fullName.split(" ")[0];
  // The owner has no holiday balance (they mark days off instead).
  const isOwner = employee.role === "owner";
  const balance = isOwner ? null : await getBalance().catch(() => null);
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 lg:px-10 lg:py-12">
      <header>
        <p className="type-condensed text-lg font-semibold text-muted">
          {formatDay(today, { weekday: "long", day: "numeric", month: "long" })}
        </p>
        <h1 className="type-display mt-1 text-3xl sm:text-4xl">
          {greeting(hourIn(tz))}, {firstName}
        </h1>
      </header>
      {aiIsConfigured() && (
        <div className="mt-8">
          <AssistantCard
            daysLeft={balance?.remaining ?? null}
            year={balance?.year ?? today.getUTCFullYear()}
            owner={isOwner}
          />
        </div>
      )}

      <section
        aria-labelledby="week-heading"
        className="mt-10 rounded-xl border border-line bg-surface"
      >
        <div className="flex items-baseline justify-between border-b border-line px-5 py-4">
          <h2 id="week-heading" className="font-semibold text-ink">
            This week
          </h2>
          <span className="type-condensed text-sm font-semibold text-muted">
            {formatDay(week[0], { day: "numeric", month: "short" })} to{" "}
            {formatDay(week[6], { day: "numeric", month: "short" })}
          </span>
        </div>
        <ol className="grid grid-cols-7 divide-x divide-line">
          {week.map((day) => {
            const isToday = day.getTime() === today.getTime();
            return (
              <li
                key={day.toISOString()}
                className={cn(
                  "px-2 py-4 text-center",
                  isToday && "bg-amber/10",
                )}
              >
                <span className="block text-xs text-muted">
                  {formatDay(day, { weekday: "short" })}
                </span>
                <span
                  className={cn(
                    "type-condensed mx-auto mt-1 flex size-9 items-center justify-center rounded-full text-xl font-bold",
                    isToday ? "bg-ink text-surface" : "text-ink",
                  )}
                >
                  {formatDay(day, { day: "numeric" })}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="border-t border-line px-5 py-4 text-sm text-muted">
          No shifts yet. Once your team is added, you&apos;ll plan the week
          here.
        </p>
      </section>

      {canManage && (
        <section aria-labelledby="setup-heading" className="mt-8">
          <h2 id="setup-heading" className="font-semibold text-ink">
            Get {employee.company.name} ready
          </h2>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2">
            {SETUP.map((step, i) => {
              const done = i < doneSteps;
              const next = i === doneSteps;
              return (
                <li
                  key={step.title}
                  className={cn(
                    "flex gap-4 rounded-xl border bg-surface p-4",
                    next ? "border-ink" : "border-line",
                  )}
                >
                  <span
                    className={cn(
                      "type-condensed flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                      done
                        ? "bg-leaf text-surface"
                        : next
                          ? "bg-ink text-surface"
                          : "bg-canvas text-muted",
                    )}
                  >
                    {done ? (
                      <Check className="size-4" aria-label="Done" />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <div>
                    <h3
                      className={cn(
                        "font-semibold",
                        done
                          ? "text-muted line-through decoration-1"
                          : "text-ink",
                      )}
                    >
                      {step.href && !done ? (
                        <Link
                          href={step.href}
                          className="underline-offset-4 hover:underline"
                        >
                          {step.title}
                        </Link>
                      ) : (
                        step.title
                      )}
                    </h3>
                    <p className="mt-0.5 text-sm text-muted">{step.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
