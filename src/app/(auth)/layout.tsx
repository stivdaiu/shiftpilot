import Link from "next/link";
import { Logo } from "@/components/logo";

// Split screen for login and signup: the form on the left,
// an example of what ShiftPilot does on the right (desktop only).
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid flex-1 lg:grid-cols-2">
      <div className="flex flex-col bg-surface px-6 py-6 sm:px-10">
        <Link
          href="/"
          className="self-start rounded-md focus-visible:outline-2 focus-visible:outline-amber"
        >
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {children}
        </div>
      </div>

      <aside className="hidden flex-col justify-center gap-8 bg-[#16223a] p-12 text-[#c9d2e0] lg:flex">
        <div className="max-w-md rounded-xl bg-white/[0.06] p-5 ring-1 ring-white/10">
          <p className="text-sm text-[#8a97ad]">Holiday request</p>
          <p className="mt-1 text-xl font-semibold text-white">
            Ana Hoxha, Friday 12 December
          </p>
          <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-[#8a97ad]">Days left after</dt>
              <dd className="type-condensed text-2xl font-bold text-white">
                13
              </dd>
            </div>
            <div>
              <dt className="text-[#8a97ad]">Others off that day</dt>
              <dd className="type-condensed text-2xl font-bold text-white">
                0 of 2
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[#8a97ad]">Cover for the evening shift</dt>
              <dd className="font-semibold text-white">
                Ardit, Bar (32 of 40 hours this week)
              </dd>
            </div>
          </dl>
          <p className="mt-5 inline-flex rounded-md bg-[#f2a93b] px-3 py-1.5 text-sm font-semibold text-[#16223a]">
            Suggested: approve
          </p>
        </div>
        <p className="max-w-md text-lg leading-relaxed">
          Every request arrives already checked against your rules, so deciding
          takes one tap.
        </p>
      </aside>
    </div>
  );
}
