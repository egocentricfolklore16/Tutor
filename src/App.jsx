import { lazy, Suspense, useEffect, useState, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import AuthLayout from "./components/Auth/AuthLayout.jsx";
import supabase from "./lib/supabase.js";
import ErrorBoundary from "./components/common/ErrorBoundary.jsx";
import LoadingCompanion from "./components/common/LoadingCompanion.jsx";
import SplashScreen from "./components/common/SplashScreen.jsx";
import { syncAndCheckAchievements } from "./lib/achievementSync.js";
import ScrollToTop from "./components/common/ScrollToTop.jsx";
import { disablePush } from "./lib/push.js";

const Community = lazy(() => import("./components/Community/community.jsx"));
const Layout = lazy(() => import("./app/Layout.jsx"));
const NotFound = lazy(() => import("./components/common/NotFound.jsx"));
const SignupPage = lazy(() => import("./components/Auth/SignupForm.jsx"));
const Overview = lazy(() => import("./components/Dashboard/Overview.jsx"));
const Study = lazy(() => import("./components/Study/StudyHome.jsx"));
const LoginPage = lazy(() => import("./components/Auth/LoginForm.jsx"));
const PlannerPage = lazy(() => import("./components/Planner/Planner.jsx"));
const StudyEnvironment = lazy(() => import("./components/Study/studyEnviron/StudyEnvironment.jsx"));
const Library = lazy(() => import("./components/Library/Library.jsx"));
const Progress = lazy(() => import("./components/Progress/Progress.jsx"));
const NoteDetail = lazy(() => import("./components/Study/NoteDetail.jsx"));
const Onboarding = lazy(() => import("./components/Auth/Onboarding.jsx"));
const AuthCallback = lazy(() => import("./components/Auth/callback/page.jsx"));
const AuthConfirm = lazy(() => import("./components/Auth/AuthConfirm.jsx"));
const AuthConfirmed = lazy(() => import("./components/Auth/AuthConfirmed.jsx"));
const Settings = lazy(() => import("./components/Settings/Settings.jsx"));
const FAQ = lazy(() => import("./components/FAQ/FAQ.jsx"));
const StudyHistoryDetail = lazy(() => import("./components/Study/StudyHistoryDetail.jsx"));
const NotificationsPage = lazy(() => import("./components/Notifications/NotificationsPage.jsx"));
const AchievementsPage = lazy(() => import("./components/Community/AchievementsPage.jsx"));
const Shop = lazy(() => import("./components/Shop/Shop.jsx"));
const TermsOfService = lazy(() => import("./components/Legal/TermsOfService.jsx"));
const PrivacyPolicy = lazy(() => import("./components/Legal/PrivacyPolicy.jsx"));

function LegacyStudyRouteRedirect() {
  const location = useLocation();
  const pathname = location.pathname.replace(/^\/study(?=\/|$)/i, "/courses");
  return <Navigate to={`${pathname}${location.search}${location.hash}`} replace />;
}

async function checkOnboardingCompletion(userId) {
  const cacheKey = `hyper-tutor:onboarding:${userId}`;
  let lastError;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const request = supabase
        .from("profiles")
        .select("onboarding_completed")
        .eq("user_id", userId)
        .maybeSingle();
      const timeout = new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Onboarding check timed out")), 5000)
      );
      const { data: profile, error } = await Promise.race([request, timeout]);
      if (error) throw error;
      const completed = Boolean(profile?.onboarding_completed);
      try {
        localStorage.setItem(cacheKey, completed ? "true" : "false");
      } catch (storageError) {
        console.warn("Unable to cache onboarding status:", storageError);
      }
      return completed;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }

  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached === "true") return true;
    if (cached === "false") return false;
  } catch (storageError) {
    console.warn("Unable to read cached onboarding status:", storageError);
  }

  throw lastError || new Error("Unable to determine onboarding status.");
}

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [onboardingError, setOnboardingError] = useState("");

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    let mounted = true;

    // Safety watchdog timer: force loading flags to false after 5 seconds if auth promises hang
    const watchdogTimer = setTimeout(() => {
      if (mounted) {
        console.error("Auth bootstrap or onboarding check timed out after 5000ms. Forcing loading resolution.");
        setLoading(false);
        setOnboardingLoading(false);
      }
    }, 5000);

    const handleOnboardingCompleted = (event) => {
      if (event.detail?.userId && sessionRef.current?.user?.id === event.detail.userId) {
        setNeedsOnboarding(false);
      }
    };

    window.addEventListener("hyper-tutor-onboarding-completed", handleOnboardingCompleted);

    const bootstrapAuth = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) {
          console.error("Error fetching session during auth bootstrap:", error);
          const errMsg = error.message || "";
          const errCode = error.code || "";
          if (
            errMsg.toLowerCase().includes("refresh token") ||
            errCode === "refresh_token_not_found" ||
            errCode === "session_not_found" ||
            errCode === "invalid_grant"
          ) {
            await supabase.auth.signOut({ scope: "local" });
            if (!mounted) return;
            setSession(null);
            setNeedsOnboarding(false);
            return;
          }
        }

        const currentSession = data?.session || null;
        if (!mounted) return;
        setSession(currentSession);

        if (currentSession?.user) {
          // Sync achievements once when app loads for signed-in user
          syncAndCheckAchievements({ quiet: false });

          setOnboardingLoading(true);
          setOnboardingError("");
          try {
            const completed = await checkOnboardingCompletion(currentSession.user.id);
            if (mounted) setNeedsOnboarding(!completed);
          } catch (profileErr) {
            console.error("Unable to determine onboarding status:", profileErr);
            if (mounted) {
              setOnboardingError(
                "We couldn't verify your onboarding status. Please refresh the page to try again."
              );
            }
          } finally {
            if (mounted) setOnboardingLoading(false);
          }
        }
      } catch (err) {
        console.error("Unhandled exception during auth bootstrap:", err);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    bootstrapAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mounted) return;

      if (event === "SIGNED_OUT") {
        if (sessionRef.current?.user?.id) {
          disablePush(sessionRef.current.user.id).catch((error) => {
            console.error("Unable to disable push notifications after sign-out:", error);
          });
        }
        setSession(null);
        setNeedsOnboarding(false);
        setOnboardingError("");
        const publicPaths = ["/login", "/signup", "/terms", "/privacy", "/auth/callback", "/auth/confirm", "/auth/confirmed", "/"];
        const currentPath = window.location.pathname;
        if (!publicPaths.includes(currentPath)) {
          window.location.href = "/login";
        }
        return;
      }

      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        setSession(nextSession);
        if (nextSession?.user) {
          setOnboardingLoading(true);
          setOnboardingError("");
          try {
            const completed = await checkOnboardingCompletion(nextSession.user.id);
            if (mounted) setNeedsOnboarding(!completed);
          } catch (profileErr) {
            console.error("Unable to determine onboarding status after auth change:", profileErr);
            if (mounted) {
              setOnboardingError(
                "We couldn't verify your onboarding status. Please refresh the page to try again."
              );
            }
          } finally {
            if (mounted) setOnboardingLoading(false);
          }
        }
      }
    });

    return () => {
      mounted = false;
      clearTimeout(watchdogTimer);
      subscription.unsubscribe();
      window.removeEventListener("hyper-tutor-onboarding-completed", handleOnboardingCompleted);
    };
  }, []);

  return (
    <ErrorBoundary>
      <SplashScreen />
      {loading || onboardingLoading ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
          <LoadingCompanion message="Loading Hyper Tutor..." />
        </div>
      ) : onboardingError ? (
        <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-center text-white">
          <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p role="alert" className="text-sm leading-6 text-slate-200">{onboardingError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-11 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              Retry
            </button>
          </div>
        </div>
      ) : (
        <BrowserRouter>
          <ScrollToTop />
          <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-slate-950 p-6"><LoadingCompanion message="Loading page..." /></div>}>
            {session ? (
              <Routes>
              <Route path="/terms" element={<TermsOfService />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/auth/confirm" element={<AuthConfirm />} />
              <Route path="/auth/confirmed" element={<AuthConfirmed />} />
              <Route path="/onboarding" element={<Onboarding session={session} />} />
              <Route path="/*" element={<Layout session={session} needsOnboarding={needsOnboarding} />}>
                <Route index element={<Overview />} />
                <Route path="Dashboard" element={<Overview />} />
                <Route path="courses" element={<Study />} />
                <Route path="courses/history/:historyId" element={<StudyHistoryDetail />} />
                <Route path="courses/:Studyid" element={<StudyEnvironment />} />
                <Route path="courses/:Studyid/notes/:noteId" element={<NoteDetail />} />
                <Route path="Study/*" element={<LegacyStudyRouteRedirect />} />
                <Route path="signup" element={<SignupPage />} />
                <Route path="signin" element={<LoginPage />} />
                <Route path="Planner" element={<PlannerPage />} />
                <Route path="Progress" element={<Progress />} />
                <Route path="Library" element={<Library session={session} />} />
                <Route path="Community/*" element={<Community />} />
                <Route path="community/*" element={<Community />} />
                <Route path="achievements" element={<AchievementsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="Shop" element={<Shop />} />
                <Route path="shop" element={<Shop />} />
                <Route path="FAQ" element={<FAQ />} />
                <Route path="Settings" element={<Settings />} />
                <Route path="*" element={<NotFound />} />
              </Route>
              </Routes>
            ) : (
              <Routes>
              <Route path="/terms" element={<TermsOfService />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/auth/confirm" element={<AuthConfirm />} />
              <Route path="/auth/confirmed" element={<AuthConfirmed />} />
              <Route path="/onboarding" element={<Onboarding />} />
              <Route
                path="/"
                element={
                  <AuthLayout>
                    <SignupPage />
                  </AuthLayout>
                }
              />
              <Route
                path="/signup"
                element={
                  <AuthLayout>
                    <SignupPage />
                  </AuthLayout>
                }
              />
              <Route
                path="/login"
                element={
                  <AuthLayout>
                    <LoginPage />
                  </AuthLayout>
                }
              />
              <Route path="*" element={<Navigate to="/login" replace />} />
              </Routes>
            )}
          </Suspense>
        </BrowserRouter>
      )}
    </ErrorBoundary>
  );
}

export default App;
