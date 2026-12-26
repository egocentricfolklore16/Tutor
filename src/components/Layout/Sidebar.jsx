import { Link, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import { ChevronDown, CircleHelp, LogOut, MoreHorizontal } from "lucide-react";
import supabase, { getSignedInUser } from "../../lib/supabase";
import { isActiveItem, MAIN_NAV, MORE_NAV } from "../../lib/navigation.js";
import { signOutUser } from "../../lib/signOut.js";
import { useProfile } from "../../app/ProfileContext";
import Avatar from "../common/Avatar";
import FeedbackDialog from "../common/FeedbackDialog";

const itemClass = (isOpen, active) =>
  `flex h-11 items-center gap-3 overflow-hidden whitespace-nowrap rounded-xl text-sm font-semibold no-underline transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/70 ${
    isOpen ? "px-3" : "justify-center"
  } ${
    active
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
  }`;

function NavItem({ item, isOpen, pathname }) {
  const active = isActiveItem(item, pathname);
  const Icon = item.icon;
  return (
    <li>
      <Link
        to={item.path}
        data-guide={item.guide}
        aria-current={active ? "page" : undefined}
        aria-label={isOpen ? undefined : item.name}
        title={isOpen ? undefined : item.name}
        className={itemClass(isOpen, active)}
      >
        <Icon size={18} aria-hidden="true" />
        {isOpen && <span>{item.name}</span>}
      </Link>
    </li>
  );
}

function Sidebar({ isOpen, toggleSidebar, user }) {
  const { profile } = useProfile();
  const location = useLocation();

  const moreIsActive = MORE_NAV.some((item) => isActiveItem(item, location.pathname));
  const [moreOpen, setMoreOpen] = useState(moreIsActive);
  useEffect(() => {
    if (moreIsActive) setMoreOpen(true);
  }, [moreIsActive]);

  const [username, setUsername] = useState(() => {
    if (user)
      return (
        user.user_metadata?.full_name ||
        user.user_metadata?.userName ||
        user.email?.split("@")[0] ||
        "User"
      );
    return "User";
  });
  const [isLoading, setIsLoading] = useState(!user);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const toggleSidebar2 = () => {
    toggleSidebar();
  };

  const confirmLogout = () => signOutUser(user?.id);

  const handleLogout = () => setFeedbackOpen(true);

  useEffect(() => {
    if (user) {
      setIsLoading(false);
      return;
    }

    const fetchUsername = async () => {
      setIsLoading(true);
      try {
        const {
          data: { user: currentUser },
        } = await getSignedInUser();

        if (!currentUser) {
          setUsername("User");
          setIsLoading(false);
          return;
        }

        const { data, error } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("user_id", currentUser.id)
          .maybeSingle();

        if (error) {
          console.error("Supabase fetch error:", error);
          setUsername(currentUser.email || "User");
        } else {
          setUsername(data?.full_name || currentUser.user_metadata?.full_name || currentUser.email || "User");
        }
      } catch (err) {
        console.error("Unexpected error:", err);
        setUsername("User");
      } finally {
        setIsLoading(false);
      }
    };

    fetchUsername();
  }, [user]);

  return (
    <>
      {/* Sidebar */}
      <aside
        aria-label="Menu and account"
        className={`${
          isOpen ? "w-60" : "w-16"
        } z-[30] min-h-screen fixed left-0 top-0 h-full flex flex-col shadow-surface bg-white dark:bg-[#14171c] text-black dark:text-white transition-all duration-300 ease-out dark-sidebar`}
      >
        {/* Logo Section */}
        <div className={`flex h-16 items-center ${isOpen ? "justify-between px-4" : "justify-center"}`}>
          <div className="flex items-center">
            {isOpen && <img src="/logo.svg" alt="Logo" className="w-12 h-7" />}
            {isOpen && (
              <Link to={"/Dashboard"} className="text-black dark:text-white no-underline">
                <span className="ml-3 block text-base font-semibold whitespace-nowrap">
                  Hyper Tutor
                </span>
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={toggleSidebar2}
            data-guide="sidebar-collapse"
            aria-label={isOpen ? "Collapse navigation menu" : "Expand navigation menu"}
            title={isOpen ? "Collapse navigation menu" : "Expand navigation menu"}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-black dark:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-all duration-300 focus:outline-none focus:shadow-focus"
          >
            <svg
              stroke="currentColor"
              fill="currentColor"
              strokeWidth="0"
              viewBox="0 0 16 16"
              height="1em"
              width="1em"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                fillRule="evenodd"
                d="M14 2H2a1 1 0 00-1 1v10a1 1 0 001 1h12a1 1 0 001-1V3a1 1 0 00-1-1zM2 1a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V3a2 2 0 00-2-2H2z"
                clipRule="evenodd"
              />
              <path fillRule="evenodd" d="M4 14V2h1v12H4z" clipRule="evenodd" />
            </svg>
          </button>
        </div>

        {/* Menu Items */}
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-2">
          <ul className="space-y-1">
            {MAIN_NAV.map((item) => <NavItem key={item.name} item={item} isOpen={isOpen} pathname={location.pathname} />)}
            <li>
              <button
                type="button"
                data-guide="nav-more"
                aria-expanded={moreOpen}
                aria-label={isOpen ? undefined : "More"}
                title={isOpen ? undefined : "More"}
                onClick={() => setMoreOpen((open) => !open)}
                className={`${itemClass(isOpen, false)} w-full`}
              >
                <MoreHorizontal size={18} aria-hidden="true" />
                {isOpen && <span className="flex-1 text-left">More</span>}
                {isOpen && <ChevronDown size={16} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${moreOpen ? "rotate-180" : ""}`} />}
              </button>
            </li>
            {moreOpen && MORE_NAV.map((item) => <NavItem key={item.name} item={item} isOpen={isOpen} pathname={location.pathname} />)}
          </ul>
        </nav>

        {/* Footer Section */}
        <div className="mt-auto p-3 border-t border-slate-100 dark:border-slate-800/60">
          {/* User Info */}
          <div className={`flex items-center ${isOpen ? "px-1" : "justify-center"}`}>
            <Avatar src={profile?.user_img} name={profile?.full_name || username} size="sm" />
            {isOpen && (
              <p className="ml-3 min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-white">
                {isLoading ? "Loading..." : profile?.full_name || username}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Log out"
            title="Log out"
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors duration-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 focus:outline-none focus:shadow-focus"
          >
            <LogOut size={15} />
            {isOpen && "Log out"}
          </button>

          <button
            type="button"
            data-guide="help-launcher"
            onClick={() => window.dispatchEvent(new CustomEvent("lumo-guide-open-menu"))}
            aria-label={isOpen ? undefined : "Open tour and tips"}
            title={isOpen ? undefined : "Tour and tips"}
            className={`mt-2 flex h-11 w-full items-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-emerald-300 ${isOpen ? "px-3" : "justify-center"}`}
          >
            <CircleHelp size={18} aria-hidden="true" />
            {isOpen && "Tour and tips"}
          </button>
        </div>
      </aside>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} onLogout={confirmLogout} user={user} />
    </>
  );
}

export default Sidebar;
