import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";
import { isActiveItem, PHONE_MORE, PHONE_TABS } from "../../lib/navigation.js";
import ResponsiveSheet from "./ResponsiveSheet";

/**
 * BottomNavBar renders a compact bottom tab bar for viewports <768px with primary routes
 * and a "More" drawer sheet for secondary items.
 */
export function BottomNavBar() {
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  const pathLower = location.pathname.toLowerCase();
  const isThreadPage = pathLower.includes("/chat/") && pathLower.split("/chat/")[1]?.trim().length > 0;
  const isNotificationsPage = pathLower === "/notifications";

  if (isThreadPage || isNotificationsPage) {
    return null;
  }

  return (
    <>
      <nav
        className="fixed bottom-0 left-0 right-0 z-[40] flex h-[calc(4rem+env(safe-area-inset-bottom))] items-center justify-around bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden dark:bg-[#14171c]/95 shadow-overlay"
        aria-label="Mobile navigation"
      >
        {PHONE_TABS.map((item) => {
          const Icon = item.icon;
          const active = isActiveItem(item, location.pathname);
          return (
            <Link
              key={item.name}
              to={item.path}
              data-guide={item.guide}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 ${
                active
                  ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "scale-110" : ""}`} />
              <span>{item.name}</span>
            </Link>
          );
        })}

        <button
          type="button"
          data-guide="nav-more"
          onClick={() => setMoreOpen(true)}
          className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 ${
            moreOpen ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-slate-500 dark:text-slate-400"
          }`}
          aria-label="Open more menu"
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      <ResponsiveSheet isOpen={moreOpen} onClose={() => setMoreOpen(false)} title="Navigation Menu">
        <div className="grid grid-cols-2 gap-3 p-1">
          {PHONE_MORE.map((item) => {
            const Icon = item.icon;
            const active = isActiveItem(item, location.pathname);
            return (
              <Link
                key={item.name}
                to={item.path}
                onClick={() => setMoreOpen(false)}
                data-guide={item.guide}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-2xl p-4 transition shadow-surface hover:shadow-surface-hover ${
                  active
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 font-semibold"
                    : "bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-slate-800/50 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-sm">{item.name}</span>
              </Link>
            );
          })}
        </div>
      </ResponsiveSheet>
    </>
  );
}

export default BottomNavBar;
