"use client";

// A client component: it takes its texts from <NextIntlClientProvider>, so opening the
// landing page from a link is instant (a server component would look up the language).
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  CalendarDays,
  Repeat,
  Stethoscope,
  MessageCircleQuestion,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { buttonClasses } from "@/components/button";
import { RosterPreview } from "@/components/roster-preview";
import { LanguageSwitcher } from "@/components/language-switcher";

const STEPS = ["team", "rules", "requests"] as const;

const REQUESTS = [
  { icon: CalendarDays, color: "text-leaf", key: "holiday" },
  { icon: Stethoscope, color: "text-danger", key: "sick" },
  { icon: Repeat, color: "text-dusk", key: "swap" },
  { icon: MessageCircleQuestion, color: "text-night", key: "balance" },
] as const;

export default function Home() {
  const t = useTranslations("landing");
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <LanguageSwitcher />
          <Link href="/login" className={buttonClasses({ variant: "ghost" })}>
            {t("logIn")}
          </Link>
          <Link href="/signup" className={buttonClasses()}>
            {t("startFree")}
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-10 pb-20 lg:grid-cols-[5fr_7fr] lg:pt-16">
          <div className="max-w-xl">
            <h1 className="type-display text-4xl leading-[1.05] sm:text-5xl lg:text-[3.1rem]">
              {t("hero.title")}
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-muted">
              {t("hero.text")}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className={buttonClasses({ size: "lg" })}>
                {t("hero.setUp")}
              </Link>
              <Link
                href="/login"
                className={buttonClasses({ size: "lg", variant: "secondary" })}
              >
                {t("logIn")}
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted">{t("hero.madeFor")}</p>
          </div>
          <RosterPreview />
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-6xl px-5 py-16">
            <h2 className="type-display max-w-lg text-3xl">
              {t("steps.title")}
            </h2>
            <ol className="mt-10 grid gap-10 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step} className="flex gap-4">
                  <span className="type-condensed flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-lg font-bold text-surface">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold text-ink">
                      {t(`steps.${step}.title`)}
                    </h3>
                    <p className="mt-1 text-muted">{t(`steps.${step}.text`)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 py-20">
          <h2 className="type-display max-w-xl text-3xl">
            {t("assistant.title")}
          </h2>
          <p className="mt-3 max-w-xl text-muted">{t("assistant.text")}</p>
          <dl className="mt-10 divide-y divide-line border-y border-line">
            {REQUESTS.map(({ icon: Icon, color, key }) => (
              <div
                key={key}
                className="grid gap-2 py-6 md:grid-cols-[2fr_3fr] md:gap-10"
              >
                <dt className="flex items-start gap-3 text-lg font-semibold text-ink">
                  <Icon
                    className={`mt-1 size-5 shrink-0 ${color}`}
                    aria-hidden="true"
                  />
                  {t(`assistant.${key}.ask`)}
                </dt>
                <dd className="text-muted md:pt-0.5">
                  {t(`assistant.${key}.answer`)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted">
          <Logo />
          <p>{t("footer")}</p>
        </div>
      </footer>
    </div>
  );
}
