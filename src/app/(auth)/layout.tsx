import Link from "next/link";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { AuthAside } from "./auth-aside";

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
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            className="rounded-md focus-visible:outline-2 focus-visible:outline-amber"
          >
            <Logo />
          </Link>
          <LanguageSwitcher />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {children}
        </div>
      </div>

      <AuthAside />
    </div>
  );
}
