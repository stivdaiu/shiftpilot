import {
  CalendarDays,
  LayoutGrid,
  Settings,
  TreePalm,
  Users,
} from "lucide-react";

// The app's main sections. `ready: false` shows them greyed out with "Soon"
// until we build them in the next steps.
export const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid, ready: true },
  { href: "/schedule", label: "Schedule", icon: CalendarDays, ready: false },
  { href: "/time-off", label: "Time off", icon: TreePalm, ready: false },
  { href: "/team", label: "Team", icon: Users, ready: false },
  { href: "/settings", label: "Settings", icon: Settings, ready: false },
] as const;
