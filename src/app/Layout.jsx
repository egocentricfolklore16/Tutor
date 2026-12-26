import React, { useState, useEffect, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import Sidebar from "../components/Layout/Sidebar";
import StudyCompanion from "../components/Study/studyEnviron/StudyCompanion";
import DashboardHeader from "../components/Dashboard/DashboardHeader";
import GlobalAITutorFab from "../components/common/GlobalAITutorFab";
import InstallPrompt from "../components/InstallPrompt";
import NotificationPromptCard from "../components/Notifications/NotificationPromptCard";
import BottomNavBar from "../components/common/BottomNavBar";
import ErrorBoundary from "../components/common/ErrorBoundary";
import OfflineNotice from "../components/common/OfflineNotice";
import LegalLinks from "../components/Legal/LegalLinks";
import { ProfileProvider, useProfile } from "./ProfileContext";
import { AITutorProvider, useAITutor } from "./AITutorContext";
import { NotificationsProvider } from "./NotificationsContext";
import { GuideProvider } from "../features/guide/GuideProvider";
import "../features/guide/lumo-guide.css";

const LumoGuide = lazy(() => import("../features/guide/LumoGuide"));
const HelpLauncher = lazy(() => import("../features/guide/HelpLauncher"));

const SIDEBAR_STORAGE_KEY = "hyper-tutor-sidebar-collapsed";

function getInitialSidebarCollapsed() {
  try {
    const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved !== null) return saved === "true";
  } catch (error) {
    console.warn("Unable to read the sidebar preference:", error);
  }
  return !window.matchMedia("(min-width: 1280px)").matches;
}

function GlobalStudyCompanion() {
  const { profile } = useProfile();
  return <StudyCompanion topic={profile?.current_topic || "your studies"} />;
}

function FloatingControls({ isStudyRoomOpen, hideNewCourse, user }) {
  const navigate = useNavigate();
  const { isOpen } = useAITutor();

  return (
    <div
      data-lumo-floating-controls
      className={`pointer-events-none fixed bottom-20 left-4 right-4 ${
        isStudyRoomOpen ? "z-[1100]" : "z-[40]"
      } ${isOpen ? "hidden" : "flex"} flex-col items-end gap-3 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] motion-reduce:transition-none ${isStudyRoomOpen ? "md:bottom-16" : "md:bottom-6"} md:left-auto md:right-6 md:w-[380px] md:px-0`}
    >
      <GlobalAITutorFab isStudyRoomOpen={isStudyRoomOpen} />
      {!hideNewCourse && (
        <button
          type="button"
          onClick={() => navigate("/courses", { state: { openCreateSession: true } })}
          data-guide="new-session"
          data-focus-hide
          aria-hidden={isStudyRoomOpen}
          tabIndex={isStudyRoomOpen ? -1 : undefined}
          aria-label="New Course"
          title="New Course"
          className={`pointer-events-auto inline-flex h-12 w-12 items-center justify-center gap-2 rounded-full bg-emerald-600 text-sm font-semibold text-white shadow-lg transition md:h-11 md:w-auto md:rounded-xl md:px-4 hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-500 dark:hover:bg-emerald-400 motion-reduce:transition-none ${
            isStudyRoomOpen ? "invisible pointer-events-none" : ""
          }`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span className="hidden md:inline">New Course</span>
        </button>
      )}
      <div data-focus-hide className={isStudyRoomOpen ? "invisible pointer-events-none" : "pointer-events-auto"} aria-hidden={isStudyRoomOpen}>
        <InstallPrompt userId={user?.id} />
      </div>
    </div>
  );
}

function Layout({ session, needsOnboarding }) {
  const [isCollapsed, setIsCollapsed] = useState(getInitialSidebarCollapsed);
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.matchMedia("(min-width: 768px)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(min-width: 768px)");
    const listener = (e) => setIsDesktop(e.matches);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  const location = useLocation();
  const isCoursesHome = location.pathname.toLowerCase() === "/courses";
  // In an open chat the button would cover Send.
  const isChatThread = /^\/community\/chat\/[^/]+/i.test(location.pathname);
  const isStudyEnvironment = location.pathname.startsWith("/courses/");
  const isSidebarExpanded = isDesktop && !isStudyEnvironment && !isCollapsed;
  const toggleSidebar = () => {
    const next = !isCollapsed;
    setIsCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
    } catch (error) {
      console.warn("Unable to save the sidebar preference:", error);
    }
  };

  const pageTitle = (() => {
    const p = location.pathname.toLowerCase();
    if (p.startsWith("/courses")) return "Courses";
    if (p.startsWith("/review")) return "Review";
    if (p.startsWith("/planner")) return "Planner";
    if (p.startsWith("/progress")) return "Progress";
    if (p.startsWith("/library")) return "Library";
    if (p.startsWith("/community")) return "Community";
    if (p.startsWith("/achievements")) return "Achievements";
    if (p.startsWith("/shop")) return "Shop";
    if (p.startsWith("/faq")) return "FAQ";
    if (p.startsWith("/settings")) return "Settings";
    if (p === "/notifications") return "Notifications";
    return "Dashboard";
  })();

  const pathLower = location.pathname.toLowerCase();
  const isStudyRoomOpen = /^\/community\/rooms\/[^/]+\/?$/.test(pathLower);
  const isFullWidthPage =
    location.pathname.startsWith("/Dashboard") ||
    location.pathname === "/" ||
    pathLower.includes("/chat") ||
    pathLower === "/notifications";

  // Extract user from session
  const user = session?.user || null;

  // Check standalone / installed status
  const isStandalone =
    (typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches) ||
    (typeof navigator !== "undefined" && navigator.standalone === true);

  if (needsOnboarding) return <Navigate to="/onboarding" replace />;

  return (
    <ProfileProvider user={user}>
      <NotificationsProvider key={user?.id} user={user}>
      <AITutorProvider session={session}>
        <GuideProvider>
        <div className="mainapp">
        <a
          href="#content"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById("content")?.focus();
          }}
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[1300] focus:rounded-xl focus:bg-emerald-700 focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to content
        </a>
        {isDesktop && <div className="contents" data-focus-hide><Sidebar isOpen={isSidebarExpanded} toggleSidebar={toggleSidebar} user={user} /></div>}

        <div
          className={`pagecontent ${
            isSidebarExpanded ? "ml-0 md:ml-60" : "ml-0 md:ml-16"
          } transition-all duration-200 ease-in-out`}
          style={{
            "--app-sidebar-width": isDesktop ? (isSidebarExpanded ? "15rem" : "4rem") : "0rem",
          }}
        >
          <div className="contents" data-focus-hide><DashboardHeader title={pageTitle} toggleSidebar={isDesktop ? toggleSidebar : undefined} /></div>
          <OfflineNotice userId={user?.id} />

          {/* Post-install notification opt-in prompt for standalone launch / installed users */}
          {user?.id && isStandalone && !isStudyEnvironment && (
            <div className="px-5 pt-4 md:px-10">
              <NotificationPromptCard userId={user.id} />
            </div>
          )}

          <div key={location.pathname} id="content" tabIndex={-1} className="page-enter min-h-[calc(100dvh-5rem)]">
            {isFullWidthPage ? (
              <ErrorBoundary inline><Outlet /></ErrorBoundary>
            ) : (
              <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
                <div className="min-w-0 flex-1">
                  <ErrorBoundary inline><Outlet /></ErrorBoundary>
                </div>
                <aside data-focus-hide aria-label="Motivation and brain teaser" className="hidden w-full self-start px-5 pb-8 md:px-10 lg:block xl:sticky xl:top-24 xl:w-[312px] xl:shrink-0 xl:pl-0 xl:pr-8">
                  <GlobalStudyCompanion />
                </aside>
              </div>
            )}
          </div>
          <footer data-focus-hide className="mt-10 border-t border-slate-200 px-5 py-4 pb-20 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 md:px-10 md:pb-4">
            <LegalLinks />
          </footer>
        </div>

        {/* Mobile Navigation Tab Bar */}
        <div className="contents" data-focus-hide><BottomNavBar /></div>

        {isStudyRoomOpen
          ? createPortal(
              <FloatingControls
                isStudyRoomOpen={isStudyRoomOpen}
                hideNewCourse={isCoursesHome || isChatThread}
                user={user}
              />,
              document.body
            )
          : (
              <FloatingControls
                isStudyRoomOpen={isStudyRoomOpen}
                hideNewCourse={isCoursesHome || isChatThread}
                user={user}
              />
            )}
        <Suspense fallback={null}>
          {!isStudyRoomOpen && (
            <div className="contents" data-focus-hide>
              <LumoGuide />
              <HelpLauncher />
            </div>
          )}
        </Suspense>
        </div>
        </GuideProvider>
      </AITutorProvider>
      </NotificationsProvider>
    </ProfileProvider>
  );
}

export default Layout;
