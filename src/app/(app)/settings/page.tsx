import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { getCurrentEmployee } from "@/lib/auth";
import { getEmployee } from "@/lib/team-server";
import { COMPANY_WIDE, ROLE_LABELS } from "@/lib/team";
import { formatDay } from "@/lib/dates";
import { SettingsTabs } from "@/components/settings-tabs";
import { ProfileForm, PasswordForm } from "@/components/account/account-forms";
import { buttonClasses } from "@/components/button";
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
