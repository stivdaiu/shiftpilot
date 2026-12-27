"use client";

import { useSyncExternalStore } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { SIDEBAR_STORAGE_KEY as KEY } from "./sidebar-state";

// The desktop sidebar can shrink to icons only. Open is the default.
// The choice is kept in localStorage and shown as <html data-sidebar="collapsed">,
// so CSS (the `collapsed:` variant) does the styling and the page never flashes.

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function isCollapsed() {
  return document.documentElement.dataset.sidebar === "collapsed";
}

function setCollapsed(collapsed: boolean) {
  const root = document.documentElement;
  if (collapsed) root.dataset.sidebar = "collapsed";
  else delete root.dataset.sidebar;
  try {
    if (collapsed) localStorage.setItem(KEY, "collapsed");
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode etc.: it still works, just isn't remembered.
  }
  listeners.forEach((l) => l());
}

export function SidebarToggle() {
  const t = useTranslations("nav");
  const collapsed = useSyncExternalStore(subscribe, isCollapsed, () => false);
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const label = collapsed ? t("expand") : t("collapse");

  return (
    <button
      type="button"
      onClick={() => setCollapsed(!collapsed)}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-amber"
    >
      <Icon className="size-4.5" aria-hidden="true" />
    </button>
  );
}
