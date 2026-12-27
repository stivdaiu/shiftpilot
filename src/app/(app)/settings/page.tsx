import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LogOut } from "lucide-react";
import { getCurrentEmployee, type CurrentEmployee } from "@/lib/auth";
import { getMyCalendarFeed } from "@/lib/calendar-feed";
import { getMyEmailPrefs } from "@/lib/email/prefs";
import { emailIsConfigured } from "@/lib/email/send";
import { getEmployee } from "@/lib/team-server";
import { COMPANY_WIDE } from "@/lib/team";
import { formatDay } from "@/lib/dates";
import type { Locale } from "@/i18n/locales";
import { SettingsTabs } from "@/components/settings-tabs";
import {
  LanguageForm,
  ProfileForm,
  PasswordForm,
} from "@/components/account/account-forms";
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
  const locale = await getLocale();
  const t = await getTranslations("settings.account");
  const tc = await getTranslations("common");

  const details: [string, string][] = [
    [t("work.company"), me.company.name],
    [t("work.role"), tc(`roles.${profile.role}`)],
    [
      t("work.team"),
      profile.teamName ??
        (COMPANY_WIDE.includes(profile.role)
          ? t("work.companyWide")
          : t("work.noTeam")),
    ],
    [t("work.jobTitle"), profile.jobTitle ?? t("work.notSet")],
    [t("work.hours"), profile.contractHours.toLocaleString(locale)],
    [
      t("work.holidayDays"),
      profile.annualLeaveDays === null
        ? t("work.companyDefault")
        : profile.annualLeaveDays.toLocaleString(locale),
    ],
    [
      t("work.startDate"),
      profile.startDate
        ? formatDay(
            new Date(profile.startDate + "T00:00:00Z"),
            { day: "numeric", month: "long", year: "numeric" },
            locale,
          )
        : t("work.notSet"),
    ],
  ];

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8 lg:px-10 lg:py-12">
      <h1 className="type-display text-3xl">{t("title")}</h1>
      <SettingsTabs active="account" showCompany={canManage} />

      <section
        aria-labelledby="profile-heading"
        className="mt-8 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="profile-heading" className="type-display text-xl">
          {t("details.heading")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("details.intro")}</p>
        <div className="mt-6">
          <ProfileForm
            fullName={profile.fullName}
            phone={profile.phone}
            email={profile.email}
          />
        </div>
      </section>

      <section
        aria-labelledby="language-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="language-heading" className="type-display text-xl">
          {t("language.heading")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("language.intro")}</p>
        <div className="mt-6 max-w-xs">
          <LanguageForm />
        </div>
      </section>

      <section
        aria-labelledby="work-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="work-heading" className="type-display text-xl">
          {t("work.heading")}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {canManage ? t("work.manage") : t("work.askHr")}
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
          {t("work.balance")}
        </Link>
      </section>

      <CalendarSection me={me} locale={locale} />
      <EmailSection me={me} />

      <section
        aria-labelledby="password-heading"
        className="mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
      >
        <h2 id="password-heading" className="type-display text-xl">
          {t("password.heading")}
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
          {t("sessions.heading")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("sessions.intro")}</p>
        <form action={signOutEverywhere} className="mt-5">
          <button
            type="submit"
            className={buttonClasses({ variant: "secondary" })}
          >
            <LogOut className="size-4" aria-hidden="true" />{" "}
            {t("sessions.button")}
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
  const t = await getTranslations("settings.account.email");

  return (
    <section
      id="email"
      aria-labelledby="email-heading"
      className="mt-6 scroll-mt-6 rounded-xl border border-line bg-surface p-5 sm:p-8"
    >
      <h2 id="email-heading" className="type-display text-xl">
        {t("heading")}
      </h2>
      <p className="mt-1 text-sm text-muted">{t("intro")}</p>
      {canManage && !emailIsConfigured() && (
        <p className="mt-3 text-sm font-semibold text-ink">{t("notSetUp")}</p>
      )}
      <div className="mt-6">
        {prefs ? (
          <EmailPrefsForm initial={prefs} canApprove={me.role !== "employee"} />
        ) : (
          <FormMessage error={t("cantLoad")} />
        )}
      </div>
    </section>
  );
}

// A private link that Google, Apple or Outlook Calendar reads by itself.
async function CalendarSection({
  me,
  locale,
}: {
  me: CurrentEmployee;
  locale: Locale;
}) {
  const t = await getTranslations("settings.account.calendar");
  // undefined = it couldn't be read; the rest of the page still works
  const feed = await getMyCalendarFeed(me.id, locale).catch(() => undefined);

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
        {t("heading")}
      </h2>
      <p className="mt-1 text-sm text-muted">{t("intro")}</p>
      <div className="mt-6">
        {feed === undefined ? (
          <FormMessage error={t("cantLoad")} />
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
                  ? t("teamManager")
                  : t("teamAll")
            }
            lastUsed={feed.lastUsed}
          />
        )}
      </div>
    </section>
  );
}
