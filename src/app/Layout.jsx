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
import LegalLinks from "../components/Legal/LegalLinks";
import { ProfileProvider, useProfile } from "./ProfileContext";
import { AITutorProvider, useAITutor } from "./AITutorContext";
import { GuideProvider } from "../features/guide/GuideProvider";
import "../features/guide/lumo-guide.css";

const LumoGuide = lazy(() => import("../features/guide/LumoGuide"));
const HelpLauncher = lazy(() => import("../features/guide/HelpLauncher"));

function GlobalStudyCompanion() {
  const { profile } = useProfile();
  return <StudyCompanion topic={profile?.current_topic || "your studies"} />;
}

function FloatingControls({ session, isStudyRoomOpen, isCoursesHome, user }) {
  const navigate = useNavigate();
  const { isOpen } = useAITutor();

  return (
    <div
      data-lumo-floating-controls
      className={`fixed bottom-20 left-4 right-4 ${
        isStudyRoomOpen ? "z-[1100]" : "z-[40]"
      } ${isOpen ? "hidden" : "flex"} flex-col items-end gap-3 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] motion-reduce:transition-none md:bottom-6 md:left-auto md:right-6 md:w-[380px] md:px-0`}
    >
      <GlobalAITutorFab session={session} isStudyRoomOpen={isStudyRoomOpen} />
      {!isCoursesHome && (
        <button
          type="button"
          onClick={() => navigate("/courses", { state: { openCreateSession: true } })}
          data-guide="new-session"
          aria-hidden={isStudyRoomOpen}
          tabIndex={isStudyRoomOpen ? -1 : undefined}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-500 dark:hover:bg-emerald-400 motion-reduce:transition-none ${
            isStudyRoomOpen ? "invisible pointer-events-none" : ""
          }`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Course
        </button>
      )}
      <div className={isStudyRoomOpen ? "invisible pointer-events-none" : ""} aria-hidden={isStudyRoomOpen}>
        <InstallPrompt userId={user?.id} />
      </div>
    </div>
  );
}

function Layout({ session, needsOnboarding }) {
  const [isOpen, setIsOpen] = useState(true);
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
  const isStudyEnvironment = location.pathname.startsWith("/courses/");
  const isSidebarExpanded = isDesktop && !isStudyEnvironment && !isOpen;
  const toggleSidebar = () => {
    setIsOpen((prev) => !prev);
  };

  const pageTitle = (() => {
    const p = location.pathname.toLowerCase();
    if (p.startsWith("/courses")) return "Courses";
    if (p.startsWith("/planner")) return "Planner";
    if (p.startsWith("/progress")) return "Progress";
    if (p.startsWith("/library")) return "Library";
    if (p.startsWith("/community")) return "Community";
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
      <AITutorProvider session={session}>
        <GuideProvider>
        <div className="mainapp">
        {isDesktop && <Sidebar isOpen={isSidebarExpanded} toggleSidebar={toggleSidebar} user={user} />}

        <div
          className={`pagecontent ${
            isSidebarExpanded ? "ml-0 md:ml-60" : "ml-0 md:ml-16"
          } transition-all duration-200 ease-in-out`}
          style={{
            "--app-sidebar-width": isDesktop ? (isSidebarExpanded ? "15rem" : "4rem") : "0rem",
          }}
        >
          <DashboardHeader title={pageTitle} toggleSidebar={isDesktop ? toggleSidebar : undefined} />

          {/* Post-install notification opt-in prompt for standalone launch / installed users */}
          {user?.id && isStandalone && !isStudyEnvironment && (
            <div className="px-5 pt-4 md:px-10">
              <NotificationPromptCard userId={user.id} />
            </div>
          )}

          <div key={location.pathname} className="page-enter">
            {isFullWidthPage ? (
              <Outlet />
            ) : (
              <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
                <div className="min-w-0 flex-1">
                  <Outlet />
                </div>
                <section className="hidden w-full self-start px-5 pb-8 md:px-10 lg:block xl:sticky xl:top-24 xl:w-[320px] xl:shrink-0 xl:px-0">
                  <GlobalStudyCompanion />
                </section>
              </div>
            )}
          </div>
          <footer className="mt-10 border-t border-slate-200 px-5 py-4 pb-20 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 md:px-10 md:pb-4">
            <LegalLinks />
          </footer>
        </div>

        {/* Mobile Navigation Tab Bar */}
        <BottomNavBar />

        {isStudyRoomOpen
          ? createPortal(
              <FloatingControls
                session={session}
                isStudyRoomOpen={isStudyRoomOpen}
                isCoursesHome={isCoursesHome}
                user={user}
              />,
              document.body
            )
          : (
              <FloatingControls
                session={session}
                isStudyRoomOpen={isStudyRoomOpen}
                isCoursesHome={isCoursesHome}
                user={user}
              />
            )}
        <Suspense fallback={null}>
          {!isStudyRoomOpen && (
            <>
              <LumoGuide />
              <HelpLauncher />
            </>
          )}
        </Suspense>
        </div>
        </GuideProvider>
      </AITutorProvider>
    </ProfileProvider>
  );
}

export default Layout;
