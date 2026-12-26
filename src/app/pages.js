// Every page's download, so that it can start before React asks for it.
export const pages = {
  Community: () => import("../components/Community/community.jsx"),
  Layout: () => import("./Layout.jsx"),
  NotFound: () => import("../components/common/NotFound.jsx"),
  TryLesson: () => import("../components/Welcome/TryLesson.jsx"),
  SignupPage: () => import("../components/Auth/SignupForm.jsx"),
  Overview: () => import("../components/Dashboard/Overview.jsx"),
  Study: () => import("../components/Study/StudyHome.jsx"),
  LoginPage: () => import("../components/Auth/LoginForm.jsx"),
  PlannerPage: () => import("../components/Planner/Planner.jsx"),
  StudyEnvironment: () => import("../components/Study/studyEnviron/StudyEnvironment.jsx"),
  Library: () => import("../components/Library/Library.jsx"),
  ReviewPage: () => import("../components/Review/ReviewPage.jsx"),
  Progress: () => import("../components/Progress/Progress.jsx"),
  NoteDetail: () => import("../components/Study/NoteDetail.jsx"),
  Onboarding: () => import("../components/Auth/Onboarding.jsx"),
  AuthCallback: () => import("../components/Auth/callback/page.jsx"),
  AuthConfirm: () => import("../components/Auth/AuthConfirm.jsx"),
  AuthConfirmed: () => import("../components/Auth/AuthConfirmed.jsx"),
  ResetPassword: () => import("../components/Auth/ResetPassword.jsx"),
  Settings: () => import("../components/Settings/Settings.jsx"),
  FAQ: () => import("../components/FAQ/FAQ.jsx"),
  StudyHistoryDetail: () => import("../components/Study/StudyHistoryDetail.jsx"),
  NotificationsPage: () => import("../components/Notifications/NotificationsPage.jsx"),
  AchievementsPage: () => import("../components/Community/AchievementsPage.jsx"),
  Shop: () => import("../components/Shop/Shop.jsx"),
  TermsOfService: () => import("../components/Legal/TermsOfService.jsx"),
  PrivacyPolicy: () => import("../components/Legal/PrivacyPolicy.jsx"),
};

const ROUTES = [
  [/^\/(dashboard)?$/, "Overview"],
  [/^\/courses$/, "Study"],
  [/^\/courses\/history\//, "StudyHistoryDetail"],
  [/^\/courses\/[^/]+\/notes\//, "NoteDetail"],
  [/^\/courses\/[^/]+$/, "StudyEnvironment"],
  [/^\/planner$/, "PlannerPage"],
  [/^\/review$/, "ReviewPage"],
  [/^\/progress$/, "Progress"],
  [/^\/library$/, "Library"],
  [/^\/community(\/|$)/, "Community"],
  [/^\/achievements$/, "AchievementsPage"],
  [/^\/notifications$/, "NotificationsPage"],
  [/^\/shop$/, "Shop"],
  [/^\/faq$/, "FAQ"],
  [/^\/settings$/, "Settings"],
];

/** The name of the page a signed-in student sees at this address, or null for any other address. */
export function pageFor(pathname) {
  const path = pathname.toLowerCase().replace(/(.)\/+$/, "$1");
  return ROUTES.find(([pattern]) => pattern.test(path))?.[1] ?? null;
}

export function preloadCurrentPage(pathname = window.location.pathname) {
  const page = pageFor(pathname);
  if (!page) return;
  // A failed download is reported when the page is shown.
  [pages.Layout, pages[page]].forEach((load) => load().catch(() => {}));
}

const APP_NAME = "Hyper Tutor";
const TITLES = {
  Overview: "Dashboard",
  Study: "Courses",
  StudyHistoryDetail: "Finished session",
  NoteDetail: "Note",
  StudyEnvironment: "Study session",
  PlannerPage: "Planner",
  ReviewPage: "Review",
  AchievementsPage: "Achievements",
  NotificationsPage: "Notifications",
};
const OTHER_TITLES = {
  "/login": "Sign in",
  "/signup": "Create your account",
  "/onboarding": "Set up your account",
  "/terms": "Terms of Service",
  "/privacy": "Privacy Policy",
};

/** What the browser tab, the history and a screen reader call this address. */
export function titleFor(pathname, signedIn = true) {
  const path = pathname.toLowerCase();
  const page = signedIn ? pageFor(path) : null;
  const name = OTHER_TITLES[path] ?? (page ? TITLES[page] ?? page : null);
  return name ? `${name} | ${APP_NAME}` : `${APP_NAME} | AI Learning Platform`;
}
