import Link from "next/link";
import {
  CalendarDays,
  Repeat,
  Stethoscope,
  MessageCircleQuestion,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { buttonClasses } from "@/components/button";
import { RosterPreview } from "@/components/roster-preview";

const STEPS = [
  {
    title: "Add your team",
    text: "Invite people by email, or upload your staff list from Excel.",
  },
  {
    title: "Set your rules",
    text: "Holiday days, shift times, rest hours and how many people you need.",
  },
  {
    title: "Let ShiftPilot handle requests",
    text: "Staff ask in chat. You approve with one tap. The rota updates itself.",
  },
];

const REQUESTS = [
  {
    icon: CalendarDays,
    color: "text-leaf",
    ask: "“Can I take 12–16 August off?”",
    answer:
      "Checks the days left and who else is off, then sends you a ready decision to approve.",
  },
  {
    icon: Stethoscope,
    color: "text-danger",
    ask: "“I'm sick, I can't come in today.”",
    answer:
      "Finds who's free, has the right role and isn't over their hours, and asks them to cover.",
  },
  {
    icon: Repeat,
    color: "text-dusk",
    ask: "“Can I swap Saturday with Ardit?”",
    answer:
      "Makes sure the swap breaks no rules, gets Ardit's yes, and updates both calendars.",
  },
  {
    icon: MessageCircleQuestion,
    color: "text-night",
    ask: "“How many holiday days do I have left?”",
    answer:
      "Answers from your real records, and only ever shows people their own data.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className={buttonClasses({ variant: "ghost" })}>
            Log in
          </Link>
          <Link href="/signup" className={buttonClasses()}>
            Start free
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-10 pb-20 lg:grid-cols-[5fr_7fr] lg:pt-16">
          <div className="max-w-xl">
            <h1 className="type-display text-4xl leading-[1.05] sm:text-5xl lg:text-[3.1rem]">
              Run your team&apos;s shifts without the group chat chaos.
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-muted">
              ShiftPilot builds the weekly rota, checks every holiday request
              against your rules, and finds cover when someone calls in sick.
              You just approve.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className={buttonClasses({ size: "lg" })}>
                Set up your team
              </Link>
              <Link
                href="/login"
                className={buttonClasses({ size: "lg", variant: "secondary" })}
              >
                Log in
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted">
              Made for cafés, restaurants, hotels and shops.
            </p>
          </div>
          <RosterPreview />
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-6xl px-5 py-16">
            <h2 className="type-display max-w-lg text-3xl">
              Ready in an afternoon
            </h2>
            <ol className="mt-10 grid gap-10 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex gap-4">
                  <span className="type-condensed flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-lg font-bold text-surface">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold text-ink">{step.title}</h3>
                    <p className="mt-1 text-muted">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 py-20">
          <h2 className="type-display max-w-xl text-3xl">
            Your staff ask. The assistant does the checking.
          </h2>
          <p className="mt-3 max-w-xl text-muted">
            Every answer comes from your records and rules, never from a guess.
            Anything that needs a decision comes to you first.
          </p>
          <dl className="mt-10 divide-y divide-line border-y border-line">
            {REQUESTS.map(({ icon: Icon, color, ask, answer }) => (
              <div
                key={ask}
                className="grid gap-2 py-6 md:grid-cols-[2fr_3fr] md:gap-10"
              >
                <dt className="flex items-start gap-3 text-lg font-semibold text-ink">
                  <Icon
                    className={`mt-1 size-5 shrink-0 ${color}`}
                    aria-hidden="true"
                  />
                  {ask}
                </dt>
                <dd className="text-muted md:pt-0.5">{answer}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted">
          <Logo />
          <p>Built in Tirana.</p>
        </div>
      </footer>
    </div>
  );
}
