import { lazy, Suspense, useEffect, useState, useRef } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import AuthLayout from "./components/Auth/AuthLayout.jsx";
import supabase, { storedSession } from "./lib/supabase.js";
import { isConnectionError } from "./lib/connection.js";
import { clearCopies } from "./lib/offline.js";
import ErrorBoundary from "./components/common/ErrorBoundary.jsx";
import LoadingCompanion from "./components/common/LoadingCompanion.jsx";
import DialogHost from "./components/common/DialogHost.jsx";
import { syncAndCheckAchievements } from "./lib/achievementSync.js";
import ScrollToTop from "./components/common/ScrollToTop.jsx";
import PageTitle from "./components/common/PageTitle.jsx";
import { pages, preloadCurrentPage } from "./app/pages.js";
import { clearPasswordRecovery, isPasswordRecoveryPending, markPasswordRecovery } from "./lib/passwordRecovery.js";

const Community = lazy(pages.Community);
const Layout = lazy(pages.Layout);
const NotFound = lazy(pages.NotFound);
const TryLesson = lazy(pages.TryLesson);
const SignupPage = lazy(pages.SignupPage);
const Overview = lazy(pages.Overview);
const Study = lazy(pages.Study);
const LoginPage = lazy(pages.LoginPage);
const PlannerPage = lazy(pages.PlannerPage);
const StudyEnvironment = lazy(pages.StudyEnvironment);
const Library = lazy(pages.Library);
const ReviewPage = lazy(pages.ReviewPage);
const Progress = lazy(pages.Progress);
const NoteDetail = lazy(pages.NoteDetail);
const Onboarding = lazy(pages.Onboarding);
const AuthCallback = lazy(pages.AuthCallback);
const AuthConfirm = lazy(pages.AuthConfirm);
const AuthConfirmed = lazy(pages.AuthConfirmed);
const ResetPassword = lazy(pages.ResetPassword);
const Settings = lazy(pages.Settings);
const FAQ = lazy(pages.FAQ);
const StudyHistoryDetail = lazy(pages.StudyHistoryDetail);
const NotificationsPage = lazy(pages.NotificationsPage);
const AchievementsPage = lazy(pages.AchievementsPage);
const Shop = lazy(pages.Shop);
const TermsOfService = lazy(pages.TermsOfService);
const PrivacyPolicy = lazy(pages.PrivacyPolicy);

// A signed-in student's page downloads while the sign-in is being checked, not after it.
if (storedSession()) preloadCurrentPage();

function LegacyStudyRouteRedirect() {
  const location = useLocation();
  const pathname = location.pathname.replace(/^\/study(?=\/|$)/i, "/courses");
  return <Navigate to={`${pathname}${location.search}${location.hash}`} replace />;
}

async function checkOnboardingCompletion(userId) {
  const cacheKey = `hyper-tutor:onboarding:${userId}`;
  let lastError;
  let cached = null;
  try {
    cached = localStorage.getItem(cacheKey);
  } catch (storageError) {
    console.warn("Unable to read cached onboarding status:", storageError);
  }
  // Onboarding is never undone, so a student who has finished it doesn't have to wait for the check.
  if (cached === "true") return true;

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

  if (cached === "false") return false;

  throw lastError || new Error("Unable to determine onboarding status.");
}

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [onboardingError, setOnboardingError] = useState("");

  const [recoveringPassword, setRecoveringPassword] = useState(isPasswordRecoveryPending);

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    let mounted = true;
    let checkedUserId = null;

    // Without a connection, open the app with the last sign-in on this device.
    const openStoredSession = () => {
      const stored = storedSession();
      if (!mounted || !stored) return false;
      setSession((current) => current ?? stored);
      setLoading(false);
      verifyOnboarding(stored.user.id);
      return true;
    };

    // Use the stored sign-in, or the signed-out view, if renewing the session hangs.
    const watchdogTimer = setTimeout(() => {
      if (mounted) {
        console.error("Auth bootstrap timed out after 5000ms.");
        if (!openStoredSession()) setLoading(false);
      }
    }, 5000);

    const handleOnboardingCompleted = (event) => {
      if (event.detail?.userId && sessionRef.current?.user?.id === event.detail.userId) {
        setNeedsOnboarding(false);
      }
    };

    window.addEventListener("hyper-tutor-onboarding-completed", handleOnboardingCompleted);

    // Runs once per signed-in user. Supabase re-emits SIGNED_IN whenever the tab
    // regains focus, and showing the loading screen then would unmount the page.
    const verifyOnboarding = async (userId) => {
      if (checkedUserId === userId) return;
      checkedUserId = userId;
      setOnboardingLoading(true);
      setOnboardingError("");
      syncAndCheckAchievements({ quiet: false });
      try {
        const completed = await checkOnboardingCompletion(userId);
        if (mounted && checkedUserId === userId) setNeedsOnboarding(!completed);
      } catch (profileErr) {
        console.error("Unable to determine onboarding status:", profileErr);
        if (mounted && checkedUserId === userId) {
          setOnboardingError(
            "We couldn't verify your onboarding status. Please refresh the page to try again."
          );
        }
      } finally {
        if (mounted && checkedUserId === userId) setOnboardingLoading(false);
      }
    };

    const bootstrapAuth = async () => {
      if (navigator.onLine === false) openStoredSession();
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
          if (isConnectionError(error) && openStoredSession()) return;
        }

        const currentSession = data?.session || null;
        if (!mounted) return;
        setSession(currentSession);
        if (currentSession?.user) verifyOnboarding(currentSession.user.id);
        else if (!error) clearCopies();
      } catch (err) {
        console.error("Unhandled exception during auth bootstrap:", err);
      } finally {
        clearTimeout(watchdogTimer);
        if (mounted) setLoading(false);
      }
    };

    bootstrapAuth();

    // Keep this callback synchronous: awaiting Supabase calls inside it can deadlock the auth client.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (event === "SIGNED_OUT") {
        checkedUserId = null;
        clearCopies();
        clearPasswordRecovery();
        setRecoveringPassword(false);
        setSession(null);
        setNeedsOnboarding(false);
        setOnboardingLoading(false);
        setOnboardingError("");
        const publicPaths = ["/login", "/signup", "/terms", "/privacy", "/auth/callback", "/auth/confirm", "/auth/confirmed", "/"];
        const currentPath = window.location.pathname;
        if (!publicPaths.includes(currentPath)) {
          window.location.href = "/login";
        }
        return;
      }

      if (event === "PASSWORD_RECOVERY") {
        markPasswordRecovery();
        setRecoveringPassword(true);
      }

      if (["SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED", "PASSWORD_RECOVERY"].includes(event) && nextSession) {
        setSession((previous) =>
          previous?.access_token === nextSession.access_token && event !== "USER_UPDATED" ? previous : nextSession
        );
        const userId = nextSession.user?.id;
        if (userId && userId !== checkedUserId) {
          setOnboardingLoading(true);
          setTimeout(() => {
            if (mounted) verifyOnboarding(userId);
          }, 0);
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

  const finishPasswordRecovery = () => {
    clearPasswordRecovery();
    window.history.replaceState(null, "", "/Dashboard");
    setRecoveringPassword(false);
  };

  return (
    <ErrorBoundary>
      <DialogHost />
      {loading || onboardingLoading ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
          <LoadingCompanion message="Loading Hyper Tutor..." />
        </div>
      ) : recoveringPassword && session ? (
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-slate-950 p-6"><LoadingCompanion message="Loading page..." /></div>}>
          <ResetPassword onDone={finishPasswordRecovery} />
        </Suspense>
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
          <PageTitle signedIn={Boolean(session)} />
          <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-slate-950 p-6"><LoadingCompanion message="Loading page..." /></div>}>
            {session ? (
              <Routes>
              <Route path="/terms" element={<TermsOfService />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/auth/confirm" element={<AuthConfirm />} />
              <Route path="/auth/confirmed" element={<AuthConfirmed />} />
              <Route path="/onboarding" element={<Onboarding session={session} />} />
              <Route path="/login" element={<Navigate to="/Dashboard" replace />} />
              <Route path="/signin" element={<Navigate to="/Dashboard" replace />} />
              <Route path="/signup" element={<Navigate to="/Dashboard" replace />} />
              <Route path="/*" element={<Layout session={session} needsOnboarding={needsOnboarding} />}>
                <Route index element={<Overview />} />
                <Route path="Dashboard" element={<Overview />} />
                <Route path="courses" element={<Study />} />
                <Route path="courses/history/:historyId" element={<StudyHistoryDetail />} />
                <Route path="courses/:Studyid" element={<StudyEnvironment />} />
                <Route path="courses/:Studyid/notes/:noteId" element={<NoteDetail />} />
                <Route path="Study/*" element={<LegacyStudyRouteRedirect />} />
                <Route path="Planner" element={<PlannerPage />} />
                <Route path="review" element={<ReviewPage />} />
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
              <Route path="/" element={<TryLesson />} />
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
