import {
  CalendarDays,
  LayoutGrid,
  Settings,
  TreePalm,
  Users,
} from "lucide-react";

// The app's main sections. `ready: false` shows them greyed out with "Soon"
// until we build them in the next steps. The names are in the messages: nav.<key>.
export const NAV_ITEMS = [
  { href: "/dashboard", key: "overview", icon: LayoutGrid, ready: true },
  { href: "/schedule", key: "schedule", icon: CalendarDays, ready: true },
  { href: "/time-off", key: "timeOff", icon: TreePalm, ready: true },
  { href: "/team", key: "team", icon: Users, ready: true },
  { href: "/settings", key: "settings", icon: Settings, ready: true },
] as const;
