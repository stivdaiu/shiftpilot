import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import {
  MobileTabBar,
  SidebarLinks,
  SidebarNav,
  TabLinks,
} from "@/components/app-shell/sidebar-nav";
import { UserMenu, UserMenuSkeleton } from "@/components/app-shell/user-menu";
import { AssistantProvider } from "@/components/assistant/assistant-context";
import { aiIsConfigured } from "@/lib/ai/model";

// The frame around every page of the app: sidebar on desktop,
// top bar + bottom tabs on phones. The user menu (session) and the menus
// (current address) load inside <Suspense>, so the frame appears instantly.
// The AI assistant (floating button + panel) is part of the frame, so it's on every page.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AssistantProvider enabled={aiIsConfigured()}>
      <div className="flex flex-1">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex">
          <Link
            href="/dashboard"
            className="m-3 rounded-md px-3 py-3 focus-visible:outline-2 focus-visible:outline-amber"
          >
            <Logo />
          </Link>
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
            <Suspense fallback={<UserMenuSkeleton />}>
              <UserMenu compact />
            </Suspense>
          </header>
          <main className="flex-1 pb-24 lg:pb-0">{children}</main>
          <Suspense fallback={<TabLinks pathname="" />}>
            <MobileTabBar />
          </Suspense>
        </div>
      </div>
    </AssistantProvider>
  );
}
