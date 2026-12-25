import { BookOpen, Calendar, HelpCircle, Layers3, LayoutDashboard, Library, Settings, TrendingUp, Users } from "lucide-react";

// The one menu definition. The desktop sidebar and the phone tab bar both read it.
// Phones have room for four tabs beside "More", so an item marked onPhone: "more" moves there.
export const MAIN_NAV = [
  { name: "Dashboard", path: "/Dashboard", icon: LayoutDashboard, guide: "sidebar-home" },
  { name: "Courses", path: "/courses", icon: BookOpen, guide: "sidebar-courses" },
  { name: "Planner", path: "/Planner", icon: Calendar, guide: "sidebar-planner" },
  { name: "Library", path: "/Library", icon: Library, guide: "sidebar-library", onPhone: "more" },
  { name: "Progress", path: "/Progress", icon: TrendingUp, guide: "sidebar-progress" },
];

export const MORE_NAV = [
  { name: "Review", path: "/review", icon: Layers3, guide: "sidebar-review" },
  { name: "Community", path: "/Community", icon: Users, guide: "sidebar-community" },
  { name: "Help", path: "/FAQ", icon: HelpCircle, guide: "sidebar-help" },
  { name: "Settings", path: "/Settings", icon: Settings, guide: "sidebar-settings" },
];

export const PHONE_TABS = MAIN_NAV.filter((item) => item.onPhone !== "more");
export const PHONE_MORE = [...MAIN_NAV.filter((item) => item.onPhone === "more"), ...MORE_NAV];

/** True when the page at `pathname` belongs to a menu item. Page addresses ignore upper and lower case. */
export function isActiveItem(item, pathname) {
  const path = pathname.toLowerCase();
  const base = item.path.toLowerCase();
  if (base === "/dashboard" && path === "/") return true;
  return path === base || path.startsWith(`${base}/`);
}
