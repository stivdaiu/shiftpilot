import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { getCurrentEmployee, type CurrentEmployee } from "@/lib/auth";
import { getMyCalendarFeed } from "@/lib/calendar-feed";
import { getMyEmailPrefs } from "@/lib/email/prefs";
import { emailIsConfigured } from "@/lib/email/send";
import { getEmployee } from "@/lib/team-server";
import { COMPANY_WIDE, ROLE_LABELS } from "@/lib/team";
import { formatDay } from "@/lib/dates";
import { SettingsTabs } from "@/components/settings-tabs";
import { ProfileForm, PasswordForm } from "@/components/account/account-forms";
import {
  CalendarLink,
  MakeCalendarLink,
} from "@/components/account/calendar-link";
import { EmailPrefsForm } from "@/components/account/email-prefs-form";
import { buttonClasses } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { signOutEverywhere } from "./account-actions";

// My account: for everyone. Your own details, password and sessions.
export default async function AccountPage() {
  const me = await getCurrentEmployee();
  if (!me) redirect("/onboarding");
  const profile = await getEmployee(me.id);
  if (!profile) redirect("/onboarding");
  const canManage = me.role === "owner" || me.role === "hr";

  const details: [string, string][] = [
    ["Company", me.company.name],
    ["Role", ROLE_LABELS[profile.role]],
    [
      "Team",
      profile.teamName ??
        (COMPANY_WIDE.includes(profile.role)
          ? "Company-wide (all teams)"
          : "Not in a team"),
    ],
    ["Job title", profile.jobTitle ?? "Not set"],
    ["Hours per week", String(profile.contractHours)],
    [
      "Holiday days per year",
      profile.annualLeaveDays === null
        ? "Company default"
        : String(profile.annualLeaveDays),
    ],
    [
      "Start date",
      profile.startDate
        ? formatDay(new Date(profile.startDate + "T00:00:00Z"), {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "Not set",
    ],
  ];

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">Settings</h1>
      <SettingsTabs active="account" showCompany={canManage} />

      <section
        aria-labelledby="profile-heading"
        className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="profile-heading" className="type-display text-xl">
          Your details
        </h2>
        <p className="mt-1 text-sm text-muted">
          Your name and phone are visible to your managers and HR.
        </p>
        <div className="mt-6">
          <ProfileForm
            fullName={profile.fullName}
            phone={profile.phone}
            email={profile.email}
          />
        </div>
      </section>

      <section
        aria-labelledby="work-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="work-heading" className="type-display text-xl">
          Your work
        </h2>
        <p className="mt-1 text-sm text-muted">
          {canManage
            ? "You can change these on the Team page."
            : "Set by HR. If something is wrong, ask them to fix it."}
        </p>
        <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="mt-0.5 font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <Link
          href="/time-off"
          className="mt-5 inline-block text-sm font-semibold text-ink underline underline-offset-4 hover:text-muted"
        >
          See your holiday balance
        </Link>
      </section>

      <CalendarSection me={me} />
      <EmailSection me={me} />

      <section
        aria-labelledby="password-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="password-heading" className="type-display text-xl">
          Password
        </h2>
        <div className="mt-6">
          <PasswordForm />
        </div>
      </section>

      <section
        aria-labelledby="sessions-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="sessions-heading" className="type-display text-xl">
          Signed-in devices
        </h2>
        <p className="mt-1 text-sm text-muted">
          Lost a phone, or logged in on a shared computer? Log out everywhere,
          then log in again here.
        </p>
        <form action={signOutEverywhere} className="mt-5">
          <button
            type="submit"
            className={buttonClasses({ variant: "secondary" })}
          >
            <LogOut className="size-4" aria-hidden="true" /> Log out on all
            devices
          </button>
        </form>
      </section>
    </div>
  );
}

// Which notifications also come by email. Emails link here (/settings#email).
async function EmailSection({ me }: { me: CurrentEmployee }) {
  // undefined = it couldn't be read; the rest of the page still works
  const prefs = await getMyEmailPrefs().catch(() => undefined);
  const canManage = me.role === "owner" || me.role === "hr";

  return (
    <section
      id="email"
      aria-labelledby="email-heading"
      className="mt-6 scroll-mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
    >
      <h2 id="email-heading" className="type-display text-xl">
        Email
      </h2>
      <p className="mt-1 text-sm text-muted">
        You always see everything in the bell. Emails are extra.
      </p>
      {canManage && !emailIsConfigured() && (
        <p className="mt-3 text-sm font-semibold text-ink">
          Emails aren’t set up yet.
        </p>
      )}
      <div className="mt-6">
        {prefs ? (
          <EmailPrefsForm initial={prefs} canApprove={me.role !== "employee"} />
        ) : (
          <FormMessage error="Your email settings can't be loaded right now. Please try again later." />
        )}
      </div>
    </section>
  );
}

// A private link that Google, Apple or Outlook Calendar reads by itself.
async function CalendarSection({ me }: { me: CurrentEmployee }) {
  // undefined = it couldn't be read; the rest of the page still works
  const feed = await getMyCalendarFeed(me.id).catch(() => undefined);

  // The address of this site, so the link works locally and online.
  const h = await headers();
  const host = h.get("host");
  const address = feed && `${host}/api/calendar/${feed.token}.ics`;

  return (
    <section
      aria-labelledby="calendar-heading"
      className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
    >
      <h2 id="calendar-heading" className="type-display text-xl">
        Add to my calendar
      </h2>
      <p className="mt-1 text-sm text-muted">
        See your shifts, time off and public holidays in Google, Apple or
        Outlook Calendar. It updates by itself.
      </p>
      <div className="mt-6">
        {feed === undefined ? (
          <FormMessage error="Your calendar link can't be loaded right now. Please try again later." />
        ) : feed === null ? (
          <MakeCalendarLink />
        ) : (
          <CalendarLink
            url={`${h.get("x-forwarded-proto") ?? "https"}://${address}`}
            webcalUrl={`webcal://${address}`}
            includeTeam={feed.includeTeam}
            teamLabel={
              me.role === "employee"
                ? null
                : me.role === "manager"
                  ? "Also show my team's shifts"
                  : "Also show every team's shifts"
            }
            lastUsed={feed.lastUsed}
          />
        )}
      </div>
    </section>
  );
}
