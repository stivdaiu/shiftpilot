import { Suspense } from "react";
import Link from "next/link";
import { after, connection } from "next/server";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import {
  MobileTabBar,
  SidebarLinks,
  SidebarNav,
  TabLinks,
} from "@/components/app-shell/sidebar-nav";
import { SidebarToggle } from "@/components/app-shell/sidebar-toggle";
import { HomeLink } from "@/components/app-shell/home-link";
import { UserMenu, UserMenuSkeleton } from "@/components/app-shell/user-menu";
import { AssistantProvider } from "@/components/assistant/assistant-context";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { ThemeToggle } from "@/components/theme-toggle";
import { aiIsConfigured } from "@/lib/ai/model";
import { flushOutbox } from "@/lib/email/outbox";

// Opening the app also sends the emails that are still waiting, after the page is shown.
// The frame itself is prepared at build time: connection() makes this part run for a real
// visit only, so a build never sends emails.
async function SendWaitingEmails() {
  await connection();
  after(() => flushOutbox());
  return null;
}

// The frame around every page of the app: sidebar on desktop,
// top bar + bottom tabs on phones. The user menu (session) and the menus
// (current address) load inside <Suspense>, so the frame appears instantly.
// The AI assistant (floating button + panel) and the notifications bell are part of the frame,
// so they're on every page.
// Texts in this frame come from client components (HomeLink, the switchers, the menus):
// a server component here would look up the language on every navigation.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AssistantProvider enabled={aiIsConfigured()}>
      <Suspense>
        <SendWaitingEmails />
      </Suspense>
      <div className="flex flex-1">
        <aside
          data-app-sidebar
          className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-x-hidden border-r border-line bg-surface transition-[width] duration-200 motion-reduce:transition-none lg:flex collapsed:w-18"
        >
          <div className="flex items-center justify-between gap-1 p-3 collapsed:flex-col">
            <HomeLink />
            <SidebarToggle />
          </div>
          <Suspense fallback={<SidebarLinks pathname="" />}>
            <SidebarNav />
          </Suspense>
          <div className="mt-auto border-t border-line p-4">
            <Suspense fallback={<UserMenuSkeleton />}>
              <UserMenu />
            </Suspense>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-2.5 lg:hidden">
            <Link href="/dashboard">
              <Logo />
            </Link>
            {/* Phones: language, theme toggle and bell next to the user menu in the top bar */}
            <div className="flex items-center gap-1">
              <LanguageSwitcher />
              <ThemeToggle />
              <NotificationBell />
              <Suspense fallback={<UserMenuSkeleton />}>
                <UserMenu compact />
              </Suspense>
            </div>
          </header>

          {/* Desktop: language, theme toggle and bell float in the top-right corner, so
              they're always visible (sidebar open or closed, and while scrolling) */}
          <div className="fixed right-5 top-4 z-40 hidden items-center gap-1 rounded-lg border border-line bg-surface shadow-sm lg:flex">
            <LanguageSwitcher />
            <ThemeToggle />
            <NotificationBell />
          </div>

          <main className="flex-1 pb-24 lg:pb-0">{children}</main>
          <Suspense fallback={<TabLinks pathname="" />}>
            <MobileTabBar />
          </Suspense>
        </div>
      </div>
    </AssistantProvider>
  );
}
