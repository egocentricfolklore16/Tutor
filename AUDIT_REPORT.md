# Hyper Tutor QA, Security, UX and Product Audit

**Audit date:** 2026-12-23  
**Scope:** Repository static review and local commands only. No live Supabase account, Vercel deployment, payment provider, browser/device farm, or production user data was accessed.  
**Status:** Static repository audit completed; runtime and live-service checks remain unverified. See coverage and manual test plan.

## Phase 1 — Map

### Route checklist

- [x] `/auth/callback`, `/auth/confirm`, `/auth/confirmed`, `/onboarding`
- [x] Signed-in shell: `/`, `/Dashboard`, `/courses`, `/courses/history/:historyId`, `/courses/:Studyid`, `/courses/:Studyid/notes/:noteId`, `/Study/*` legacy redirect, `/signup`, `/signin`, `/Planner`, `/Progress`, `/Library`, `/Community/*`, `/community/*`, `/achievements`, `/notifications`, `/Shop`, `/shop`, `/FAQ`, `/Settings`, catch-all
- [x] Signed-out shell: `/`, `/signup`, `/login`; auth routes above; all other paths redirect to `/login`
- [x] Nested community routes (from `Community`): `/u/:userId`, `/rooms/:roomId`, `/help/:postId`, `/achievements`, nested catch-all
- [x] Route definitions and auth branch opened in `src/App.jsx`; shell/layout opened in `src/app/Layout.jsx`; nested community route definitions located in `src/components/Community/community.jsx`.

### Page/component checklist

- [x] Auth: `AuthConfirm`, `AuthConfirmed`, `AuthLayout`, `LoginForm`, `Onboarding`, `SignupForm`, callback page
- [x] Community pages and dialogs: `AchievementsPage`, `AskQuestionModal`, `ChatInbox`, `ChatThread`, `ChooseUsernameCard`, `ForumPostDetail`, `FriendPicker`, `GroupStudySessions`, `HelpForum`, `PeerTutors`, `RequestJoinModal`, `ResourceCard`, `ResourcePicker`, `SessionRoom`, `StudyRoomsLobby`, `UserProfilePage`, `VirtualStudyRoom`, `community`
- [x] Dashboard: `AISuggestions`, `AchievementsCard`, `AnalyticsDashboard`, `CommunitySpotlight`, `DashboardHeader`, `DashboardStatsBar`, `KeepsSlipping`, `Leaderboard`, `Overview`, `QuickActions`, `QuickShortcuts`, `RecentActivity`, `StudyStats`, `StudyStreak`, `UpcomingSession`, `WeakAreaCard`
- [x] FAQ/feedback: `FAQ`; `AdminFeedbackDashboard`, `FeedbackModal`, `InlineTutorFeedback`, `MyFeedback`, `PromptBanner`, `RoadmapBoard`
- [x] App chrome/common: `InstallPrompt`, `Sidebar`, `Library`, `NotificationCenter`, `NotificationPromptCard`, `NotificationsPage`, `ErrorBoundary`, `FeedbackDialog`, `GlobalAITutorFab`, `LoadingCompanion`, `LumoAvatar`, `NotFound`, `PageContainer`, `ResourcePreviewModal`, `ResponsiveSheet`, `ScrollToTop`, `SplashScreen`, `TargetCursor`, `BottomNavBar`, `Avatar`, `AchievementIcon`, `CollapsibleSection`
- [x] Planner: `Calendar`, `DeadlineManager`, `ExternalCalendarSync`, `Planner`, `PlannerActivityModal`, `PlannerStatsBar`, `RecurringSetup`, `SessionScheduler`, `TimeBlocking`
- [x] Progress: `Progress`, `StudyTrendChart`, `studyTrendUtils`
- [x] Settings/shop: `Billing`, `NotificationSettings`, `PaystackCheckoutButton`, `Settings`, `SocraticStrictness`, `Shop`
- [x] Study pages/tools: `NoteDetail`, `StudyHistoryDetail`, `StudyHome`, `StudyPage`, `input`, `AITutorChat`, `ChatHistoryDrawer`, `Flashcards`, `NoteEditor`, `PlaceholderPage`, `PomodoroTimer`, `PracticeQuestions`, `ResourceAttachments`, `SessionControls`, `StudyCompanion`, `StudyEnvironment`, `StudySession`, `TypewriterText`
- [x] Mascot, animation and guide components located: `fan-gallery`, `fan-layout`, `fan-motion`, `fan-playback`, `viewport-playback`; mascot `HyperOwl`, `OwlCalibrator`, `PlannerMascotLane`, `ProgressMascot`, `poses`, `useOwlEyeBehavior`, `useOwlMood`; guide `GuideProvider`, `HelpLauncher`, `LumoGuide`, `guideConfig`, `useGuide`.
- [x] The full `src/` file inventory was enumerated (over 150 source/style modules). Shared feature subtrees enumerated: `features/community/{components, hooks, services, utils}`, `features/gamification/{components,hooks,services,utils}`, and `features/guide/`. Individual workflow behavior is assessed in later sections; unexercised flows are explicitly labeled.

### State, hooks, services and entry points

- [x] Contexts: `src/app/AITutorContext.jsx`, `src/app/ProfileContext.jsx`
- [x] Hooks: `src/hooks/{useCombinedSessions,useFeedbackPrompts,useInAppNotifications,useLeaderboard,useNotifications,usePlanner,useSlippingSessions,useStreak,useStudySession,useTheme}.js`; community `useActivityFeed`, `useFriends`, `useGroups`, `useLeaderboard`; gamification `useCelebrations`, `useGamification`, `useLevelProgress`; guide `useGuide`; mascot `useOwlEyeBehavior`, `useOwlMood`
- [x] Core services/libs: `achievementSync`, `aiActionRegistry`, `aiTutor`, `authErrors`, `collaboration`, `communityChat`, `communityTheme`, `dates`, `educationLevel`, `feedback`, `gamification`, `googleCalendarSync`, `leaderboardUtils`, `learnerType`, `learningStyle`, `lumoPrompts`, `notifications`, `onboarding`, `plannerSchema`, `plannerUtils`, `preferredTime`, `primaryGoal`, `push`, `sessionService`, `streaks`, `streaksCore`, `studyDays`, `studyStatsUtils`, `supabase`, `userSubjects`, `weeklyHours`, `accessibility`, `sanitizePartialMarkdown`, and `lib/realtime`
- [x] Community services: `feedService`, `friendsService`, `groupsService`, `leaderboardService`, `reportsService`; gamification service: `gamificationService`
- [x] Entrypoints/configuration: `src/main.jsx`, `src/App.jsx`, `vite.config.js`, `tsconfig.json`, `eslint.config.js`, `vercel.json`, `netlify.toml`, `tailwind.config.ts`, `package.json`

### Backend/schema checklist

- [x] Edge Functions discovered: `ai-tutor`, `ai-tutor-chat`, `paystack-webhook`, `planner-reminders`, `send-notifications`, `send-push`, `send-test-notification`, `verify-payment`; shared/helper files under `_shared` and AI-tutor modules were enumerated. These are source-deployed functions; their deployed status/configuration is not confirmed.
- [x] SQL migrations enumerated: `002_study_sessions.sql` through `033_word_resources_support.sql` (including both `025_*` files); `migrations/033_pwa_and_notifications.sql`, `034_planner_upgrade.sql`, dated migrations `20250510000000` through `20261121000000`, `feedback_system_functions.sql`, and `tests/notifications_test.sql`. There are duplicate/out-of-order numbering and distinct migration directories; deployment history is not available locally.
- [x] Tables referenced by client or SQL include: `Study`, `profiles`, `study_notes`, `study_flashcards`, `resources`, `session_notes`, `session_flashcards`, `session_resources`, `session_quizzes`, `session_quiz_questions`, `session_quiz_attempts`, `study_session_logs`, `study_history`, `study_pomodoros`, `daily_session_tracking`, `users_streaks`, `streak_days`, `streak_slipping`, `user_preferences`, `ai_conversations`, `ai_messages`, `ai_tutor_requests`, `study_plans`, `study_plan_milestones`, `study_plan`, `library_resources`, `knowledge_gaps`, `ai_notes`, `ai_token_usage`, `ai_error_log`, `plans`, `payments`, `subscriptions`, `user_subjects`, `planner_recurrence_rules`, `planner_activities`, `planner_occurrence_overrides`, `planner_reminders`, `time_blocks`, `deadlines`, `recurring_sessions`, `notification_preferences`, `push_subscriptions`, `notification_log`, `in_app_notifications`, `conversations`, `conversation_participants`, `conversation_mutes`, `messages`, `message_reactions`, `pinned_messages`, `message_reports`, `friendships`, `peer_tutor_profiles`, `match_requests`, `study_groups`, `study_group_members`, `study_group_join_requests`, `study_group_bans`, `study_group_invites`, `group_study_sessions`, `group_study_session_participants`, `study_rooms`, `community_profiles`, `activity_events`, `activity_cheers`, `community_reports`, `forum_posts`, `forum_answers`, `forum_votes`, `forum_reports`, `feedback`, `feedback_replies`, `feedback_votes`, `feedback_rewards`, `feedback_prompts`, `feedback_prompt_events`, `user_feedback_state`, `flashcard_reviews`, `milestone_claims`, `xp_history`.
- [x] Storage buckets: `resources`, `user-images` (from migrations); policies in source are inspected in phase 5. Live bucket existence/configuration remains unverified.
- [x] Client/public environment names found: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_PAYSTACK_PUBLIC_KEY`, `VITE_SITE_URL`, `VITE_VAPID_PUBLIC_KEY`. Edge Function names: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `AI_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `OPENAI_MODEL`, `GROQ_MODEL`. Only variable names were inspected; `.env` values were not printed or copied. `.env.example` currently declares only the first three names above.
- [x] Supporting inventory read: `docs/live-schema.json`, `docs/frontend-db-mismatches.md`, `README.md`. The mismatch document makes claims against a different/live schema snapshot; those claims are not treated as independently confirmed live behavior.

**Inventory limitation:** Route, subsystem, function, migration, table-reference, bucket, and environment-name inventories were collected. This was not a literal open-and-review of every leaf component and every SQL policy; detailed source tracing prioritized connected user flows and high-risk code. The report calls out the resulting coverage gaps rather than treating unreviewed code or production state as verified.

## Phase 2 — Run

| Check | Result | Evidence |
|---|---|---|
| Install | **PASS** | `pnpm install --frozen-lockfile`; lockfile unchanged; 333 packages linked. pnpm warned that `esbuild@0.28.2` build scripts were ignored. |
| Type-check | **NOT AVAILABLE** | No `typecheck`/`check` script and no TypeScript compiler dependency in `package.json`; `pnpm exec tsc --noEmit` fails: `Command "tsc" not found`. `tsconfig.json` allows JS but sets `checkJs: false`, so it is not an effective JS typecheck. |
| Lint | **FAIL** | `pnpm lint`: 6 errors, 2 warnings. Errors: empty blocks and unused `onboardingError` in `src/App.jsx` (55, 65, 74); unused `background` argument in `src/components/Planner/PlannerStatsBar.jsx:85`; empty blocks in `src/components/Study/studyEnviron/AITutorChat.jsx` (549, 621). Warnings: missing callback/effect deps in `src/app/AITutorContext.jsx:442` and `src/components/Study/studyEnviron/ChatHistoryDrawer.jsx:115`. |
| Tests | **FAIL** | `pnpm test`: 335 total, 334 pass, 1 failing test file. `test/useStreak.test.js` fails to load `src/lib/realtime/index.js` because that file imports `../supabase` without `.js`; Node ESM reports `ERR_MODULE_NOT_FOUND` for `src/lib/supabase`. Vite resolves this import, but the committed Node test command does not. |
| Production build | **PASS WITH WARNING** | `pnpm build` with Vite 7.3.6: 2,720 modules transformed. Main JS is 2,922.30 kB (793.12 kB gzip); CSS 328.58 kB (48.48 kB gzip). Main chunk exceeds Vite's 500 kB warning threshold. Only `HelpLauncher`, `LumoGuide`, and `ChatHistoryDrawer` are separate JS chunks in this build. |
| Dependency audit | **FAIL** | `pnpm audit`: 16 vulnerabilities (2 critical, 8 high, 4 moderate, 2 low), as resolved from the package registry on audit date. Highest risks: `vite` resolved 7.3.6 (critical advisory patched at 7.3.8); `react-router` resolved 7.18.4 (two high advisories patched at 7.18.5); `cross-spawn` under ESLint <7.1.1 (critical, dev-tool chain); `zod` resolved 4.6.5 (high, patched at 4.6.6). Additional advisories affect `launch-editor`/Vite, `parse5` through `rehype-katex`, `es-toolkit` through Recharts, `semver`, and KaTeX. Full packages/advisories are visible in the command result; upgrade within compatible ranges and rerun audit before release. |

**Install/test caveats:** Install did not modify tracked files other than this report. Test execution is local Node-only; no test drives a browser, external provider, live RLS, or payment endpoint.

## Phase 3 — Trace actions and backend flows

Source-level flows were followed from route/UI to handlers and Supabase or Edge Function calls for authentication, planner CRUD, study-session completion/material persistence, AI tutor, feedback, billing/payment, settings, notifications, community/friendship, progress, and gamification. Where the source points to a table/function whose deployed state is unknown, the report distinguishes the local-code fact from live impact. No browser clicks or production requests were made.

### Confirmed or suspected broken flows

| ID | Severity | Confidence | Feature / evidence | Steps and expected vs actual | Cause and suggested fix |
|---|---|---|---|---|---|
| B-01 | High | CONFIRMED (source); runtime trigger untested | Study break notification, `src/components/Study/studyEnviron/StudyEnvironment.jsx:473`; the file's lucide import list at lines 3–20 omits `X`. | Start a study session and reach the break-notification branch. It renders `<X>`; expected a dismissible notification, actual likely `ReferenceError: X is not defined` when that branch mounts. | Import the icon or use an already imported icon, then add a branch-render test. |
| B-02 | High | CONFIRMED (repository mismatch); deployed impact SUSPECTED | AI tutor invoke, `src/lib/aiTutor.js:16`; `supabase/functions/` contains `ai-tutor` and `ai-tutor-chat`, but no `ai-chat` function folder. `AITutorContext.jsx` and `NoteEditor.jsx` call this helper. | Send a message from a caller of `invokeAiTutor`. Expected the locally defined tutor endpoint to answer; actual client invokes `ai-chat`, which is not present in the checked-in Edge Function set and may return 404 unless a separately deployed legacy function exists. | Align the client and deployed function name; add an integration test that checks the selected function contract. Confirm remote function inventory before release. |
| B-03 | High | SUSPECTED | Planner client/schema contract, `src/hooks/usePlanner.js:127–151,315–316,437,471,565,592,668–699`; checked-in `supabase/migrations/034_planner_upgrade.sql` defines the new planner tables while this client still accesses `deadlines`, `time_blocks`, and `recurring_sessions`. No checked-in SQL creates `deadlines` or `recurring_sessions`; query errors are logged at lines 150–151 and may leave an incomplete planner. | Open Planner and load/create deadline, time-block, or recurring activity. Expected persisted and visible items; actual depends on production schema and can be missing data or failed CRUD. | Establish one authoritative schema, migrate client queries/CRUD to it or provide explicit compatibility migrations, and render query errors in the page. Do not assume the checked-in migrations are deployed. |
| B-04 | Medium | CONFIRMED | Feedback button/dialog, `src/components/Dashboard/Overview.jsx:225–231`, `src/components/common/FeedbackDialog.jsx:15–33`. | Choose “Give us feedback,” submit. Expected feedback to reach support; actual history is stored in this browser's `localStorage` and success UI is shown, with no server submission in this component. | Connect to the existing feedback service and show server-confirmed result, or label it as a local draft instead of submitted feedback. |
| B-05 | High | CONFIRMED | Billing downgrade, `src/components/Settings/Billing.jsx:86–91,203–205`. | Choose “Downgrade to Free.” Expected a scheduled cancellation/downgrade; actual only sets a TODO notice and changes no subscription. | Implement server-side downgrade/cancel-at-period-end policy and confirmation, or remove/disable the control until supported. |
| B-06 | Medium | CONFIRMED (asset + code); offline failure not device-tested | Service-worker install cache, `public/sw.js:4–20`; `public/logo.png` is absent, while listed icon PNGs exist. `cache.addAll` is all-or-nothing and its error is swallowed. | Install/first-load the PWA then go offline. Expected shell cache; actual missing `/logo.png` causes precache rejection, and catch suppresses it, so no listed shell assets are guaranteed cached. | Remove/fix the missing asset and report install-cache failure; test cold offline launch on an installed device. |
| B-07 | Medium | CONFIRMED | Terms/privacy link buttons, `src/components/Auth/LoginForm.jsx:215`. | Click Terms or Privacy Policy. Expected readable legal documents; actual browser alert says each is “to be implemented.” | Publish and link current legal documents before collecting account data, with minor-specific consent language reviewed by counsel. |
| B-08 | High | CONFIRMED in migration; deployed status UNVERIFIABLE | Friendship RLS, `supabase/migrations/20250523000000_leaderboard.sql:17–22`, combined with friends-only feed read policy in `supabase/migrations/20250526000000_activity_feed_and_community.sql:25–45`. | Authenticated client can insert/update a friendship row involving itself and set `status='accepted'`; expected acceptance by the other person, actual policy checks only that caller is either participant. If deployed, this can grant access to friends-visible feed events. | Restrict status transitions to an authenticated acceptance action (RPC/trigger) and test two-account attempts. |
| B-09 | High | CONFIRMED in migration; deployed status UNVERIFIABLE | Reward RPC, `supabase/020_gamification.sql:6–35`, and completion RPCs in `supabase/029_fix_session_materials_persistence_and_atomic_completion.sql:37–110` and `supabase/032_streak_system_upgrade.sql:255–329`. | An authenticated user can call `award_user_rewards` for their own ID with caller-selected XP/gem amounts; completion RPC accepts caller-provided `p_xp`/`p_gems` and forwards them. Expected server-computed rewards; actual values are client-controlled within own account. | Derive award amounts from validated server-side activity and enforce idempotency; test direct RPC invocation as an ordinary user. |
| B-10 | High | CONFIRMED in migration; deployed status UNVERIFIABLE | Profile row policy, `supabase/005_profiles.sql:22–24`; same table receives `xp_points` and `gems` in `supabase/020_gamification.sql:1–2`. | User may update their own profile row under `FOR ALL`; expected protected reward columns, actual row ownership alone does not restrict which columns the owner can change. | Move authoritative balances to a server-controlled table/column policy and deny client updates to reward fields. |
| B-11 | High | SUSPECTED | Socratic enforcement: `supabase/functions/ai-tutor-chat/index.ts:35–70`, `supabase/functions/ai-tutor/strictnessRules.ts:3–29`, and prompt logic in `supabase/functions/ai-tutor-chat/prompt.ts:29–90`. The request-supplied conversation history contributes to the attempt count. | Submit fabricated prior assistant/user turns followed by a request for a full answer. Expected only real tutor turns to count toward relaxation; actual server counts client-supplied history, so a client can potentially satisfy the attempt threshold without real guidance. Model-policy bypass itself was not executed. | Track/validate conversation turns server-side, don't trust caller-provided assistant messages for policy state, and add adversarial policy tests. Treat prompt rules as guidance, not a hard answer filter. |
| B-12 | High | CONFIRMED (source); abuse not exercised | AI request controls: `supabase/functions/ai-tutor/rateLimit.ts:1–24` (DB count errors fail open and check/insert is non-atomic); `supabase/functions/ai-tutor-chat/index.ts:35–72` accepts chat input but has no corresponding rate-limit call in this handler. | Under DB errors/concurrent requests or through the chat endpoint, expected per-user request/cost bounds; actual limits can be bypassed or are absent on this endpoint. | Fail closed or use atomic server-side quotas and apply shared cost/input budgets to every AI endpoint. |
| B-13 | High | CONFIRMED (source); provider outcome untested | Paystack webhook catch, `supabase/functions/paystack-webhook/index.ts:107–116`. | Cause webhook processing to throw after signature validation. Expected non-2xx for retryable failure or durable dead-letter handling; actual catch returns HTTP 200 with an error payload, which can acknowledge an event Paystack will not retry. | Return retryable non-2xx unless processing is durably recorded; test duplicate delivery and failure recovery. |

### Other traced behavior

- Authentication: `src/App.jsx` bootstraps the Supabase session, has auth-state handling and guarded route branches. `LoginForm.jsx` wires password login, password reset, confirmation resend, and Google OAuth; provider configuration, email delivery, expired-token behavior, and deep-link refresh were not exercised. “Remember me” calls `getSession` then `setSession` with the same tokens, so it does not select a distinct persistence policy.
- Study-session completion/materials: client hooks and completion RPCs connect study data and session materials; SQL includes transactional completion and material persistence. No live transaction, deletion, or Library retention test was run. Reward amount integrity is reported as B-09.
- Progress: `src/components/Progress/Progress.jsx:30–58` queries user sessions, history, and resource count rather than hardcoding starter metrics. It does not inspect `historyError`, so a history query failure can silently omit completed sessions; no fresh-account/live-data verification was possible.
- Settings: preference inputs update local form state and “Save All Settings” writes profile preferences; dark mode toggles through the same component on mobile and desktop in source. No mobile browser test; accessibility preferences are not confirmed to affect all components.
- Chat scroll code in `src/components/Study/studyEnviron/AITutorChat.jsx:119–156` requests scrolling on new messages and respects the user's position; visual/browser behavior remains untested.
- Asset URL sanitization helpers are used in visible resource/chat-link render paths; no `dangerouslySetInnerHTML` matches were found in `src`. This static result is not a full XSS penetration test.

## Phase 4 — Re-check reported past bugs

| Reported bug | Status | Evidence / qualification |
|---|---|---|
| Planner rejects 100 hours | UNVERIFIABLE (requirement ambiguous) | `PlannerActivityModal.jsx:284–289,535–536` caps an individual activity at 720 minutes (12 hours); a 100-hour single session is rejected. That is consistent with the activity-duration guard, but the expected unit/use case behind the original report is unknown. Settings caps weekly study hours at 80 (`Settings.jsx:154`), so 100 is not accepted there either. |
| Planner allows a past date/time | FIXED in current form validation; server-side validation UNVERIFIABLE | `PlannerActivityModal.jsx:279–281` rejects selected activity start times earlier than now. No direct API/database test was possible; deadline semantics may differ. |
| Planner sessions missing from weekly calendar | UNVERIFIABLE / schema risk | Planner renders fetched activities and group sessions (`Planner.jsx:48–74`), but its client/schema divergence is documented in B-03. No live rows or browser calendar were available. |
| Progress shows placeholder data for new users | UNVERIFIABLE | Progress queries user-scoped `Study`, `study_history`, and `session_resources` (`Progress.jsx:30–58`) and has empty-state text; no fabricated placeholder dataset is evident in the inspected component. History errors are not checked, and a real new-user account was unavailable. |
| Side menu keeps Home active after dashboard navigation | FIXED in source | `src/app/Layout.jsx:50–67` derives current navigation state from the current pathname, including Dashboard and `/`; runtime route transitions were not browser-tested. |
| Study environment `isToolsOpen is not defined` | FIXED in checked-in source | No `isToolsOpen` occurrence exists under `src`; cannot verify a deployed stale bundle. |
| Duplicate orange/red AI buttons | UNVERIFIABLE | Source contains multiple tutor entry points/components, but no visual runtime at relevant breakpoints was exercised to establish whether two controls are simultaneously visible or duplicates. |
| Widgets overlap timer and “Add” button | UNVERIFIABLE | Requires viewport/render testing at specified sizes; no browser/device test ran. |
| AI Tutor button and side panel scroll instead of staying fixed | UNVERIFIABLE | No visual inspection/browser test; source alone does not establish computed positioning or stacking behavior. |
| Chat does not auto-scroll | FIXED in source, runtime UNVERIFIABLE | Scroll-to-bottom logic and new-message effects are present in `AITutorChat.jsx:119–156`; actual behavior with streaming/long chats was not exercised. |
| Settings listed in two menus | FIXED / responsive duplication appears intentional | Navigation state is pathname-based; both desktop sidebar and mobile bottom navigation can define Settings as responsive alternatives. No screenshot was captured to verify viewport visibility. |
| Dark mode not switching on mobile | UNVERIFIABLE | Settings has a shared dark-mode state/toggle; no mobile device/browser render was available. |
| “Give us feedback” does not work | STILL BROKEN as service submission | The dialog accepts input and stores it in local storage, then presents success (`FeedbackDialog.jsx:15–33`); it does not submit feedback remotely. See B-04. |
| Streak shows 0d or wrong fire icons | UNVERIFIABLE | `StudyStreak.jsx` distinguishes loading/error states and renders status-dependent icons, but current/longest streak computation and timezone behavior require live user data. |
| Study room join says “Study room not found or closed” | UNVERIFIABLE | Room/group client and schema are present, but no authenticated room, production schema, or join attempt was available. |
| App not rendering on Vercel | UNVERIFIABLE | Local production build passes. No Vercel deployment, project settings, runtime logs, or deep-link refresh test was accessed. |

## Phase 5 — Deep checks (static evidence only)

### Security, privacy, payments, and integrity

| Area | Finding / evidence | Assessment |
|---|---|---|
| Authentication | `App.jsx` has route gating/session bootstrap; password login, password reset, confirmation resend, and OAuth handlers are present. OAuth requests Google Calendar event scope from the shared login handler (`LoginForm.jsx:105–122`), which appears broader than authentication alone. | Flow existence CONFIRMED; email verification, refresh-token expiry, redirect allowlists, provider configuration, and least-privilege consent UNVERIFIABLE without Supabase config/account. Confirm whether calendar scope is required at login; request it only when the user connects calendar. |
| RLS and cross-account isolation | Migrations contain ownership policies for profiles, study records/materials, billing reads, notifications, planner tables, groups, chat, and reports. Examples include `005_profiles.sql`, `003_study_tools.sql`, `034_planner_upgrade.sql`, and community migrations. Policies generally compare a row owner/user ID with `auth.uid()`, but profile, streak, friendship, and streak-day policies grant broader own-row writes (B-08–B-10 and R-01 below). | Static policy text is not proof of deployed RLS. No two-account select/insert/update/delete test was performed, and migrations in separate directories appear out of order/duplicated. Treat production table coverage and effective policies as UNVERIFIABLE until reconciled with `pg_policies` in a controlled staging project. |
| Storage | `resources` bucket is private, configured to 10 MB and an allowlist of document/image/text MIME types in `033_word_resources_support.sql:4–34`; upload/read/delete paths are scoped under the authenticated user's UUID in `003_study_tools.sql:52–70`. `user-images` operations are similarly folder-scoped in `008_user_profile_images.sql:7–20`. | Source rules are reasonably scoped; deployed bucket policies, object ownership, signed URL expiry, content sniffing, and uploaded-file malware handling are UNVERIFIABLE. MIME allowlists do not validate file contents. |
| Edge Function auth/input | `ai-tutor` authenticates a bearer token, queries user-scoped session state, validates body/message limits, and uses a 30-per-10-minute rate check (the check itself has B-12 weaknesses). `ai-tutor-chat` authenticates before invoking its service-role client, but accepts arbitrary `conversationHistory` and has no handler-level size/rate budget (`index.ts:35–72`). Push/reminder function auth depends on deployment secrets/config and was not live-tested. | Auth checks are present in inspected AI handlers; protect all service-role paths with the same input caps, ownership checks, atomic quotas, and explicit error responses. Never log secrets or raw authorization values. |
| AI safety / minors | Both AI prompt paths ask for Socratic responses and compassionate distress handling (`ai-tutor/systemPrompt.ts:60`; `ai-tutor-chat/prompt.ts:112`). The 988 reference is US-specific, while the app targets users including Nigeria; no locale-aware support directory or tested escalation flow is evident. Guardrails are prompt-based and request history is client-controlled (B-11); prompt injection, harmful-answer refusal, long-context behavior, retries, and model output were not exercised. | Do not treat prompt text as a hard safeguard. Add locale-aware crisis resources and human-reviewed safeguarding policy for minors; evaluate adversarial prompts with explicit expected outcomes and provider-independent fallback behavior. |
| Payments | Webhook checks HMAC-SHA512 over raw body before JSON parsing (`paystack-webhook/index.ts:5–55`). Shared processing reads the plan from the database, checks amount/currency and metadata, and includes reference-based duplicate handling (`_shared/payment-processor.ts`). | Signature verification and server-side amount checks are present in source. No real/test-provider webhook, duplicate/out-of-order, refund, abandoned checkout, or subscription lifecycle was executed. Webhook 200-on-error behavior is B-13; downgrade is B-05. |
| XP, gems, streaks | `award_user_rewards` restricts the target to `auth.uid()` but accepts arbitrary caller-supplied amounts (`020_gamification.sql:6–35`). `users_streaks` gives owners `FOR ALL` (`017_streak_tracking.sql:11–13`); `streak_days` permits owner inserts/updates (`032_streak_system_upgrade.sql:16–26`). Streak RPC code computes a 3:00 AM cutoff/timezone and completion is transactional in checked-in migrations. | High integrity risk: own-account scoping does not stop falsifying balances or streak history. See R-01. Server computation exists, but direct table/RPC policies undermine its authority. Two-user and duplicate-claim behavior not live-tested. |
| Materials retention | Migration 029 explicitly changes `session_notes`, `session_flashcards`, `session_resources`, and `session_quizzes` foreign keys to `ON DELETE SET NULL`; Library queries those tables (`Library.jsx:197–212`). Session completion also creates `study_history` before deleting the active `Study` row. | Intended completion/deletion retention is CONFIRMED in checked-in source; actual migration deployment and storage object cleanup/retention are UNVERIFIABLE. Legacy tables `study_notes`, `study_flashcards`, and `resources` still cascade on Study deletion (`003_study_tools.sql:1–23`) and should not be confused with the `session_*` library records. |
| XSS / content | No `dangerouslySetInnerHTML` matches in `src`; resource/chat links use `sanitizeUrl` in key render paths. | Static review only; no payload execution, Markdown library audit, URL scheme fuzzing, upload scanning, or CSP/header validation. |
| Privacy and legal | Login terms/privacy controls explicitly say “to be implemented” (B-07). Settings Privacy offers deletion of AI chat history only (`Settings.jsx:150,164–175`); no account deletion or user data export flow was found in the inspected source. | High trust/compliance gap for a product serving minors. Add clear retention/processor disclosures, consent/guardian process as applicable, export, deletion, and age-appropriate privacy controls. Obtain Nigerian NDPA advice from qualified counsel; this audit is not legal advice. |
| Community safety | Reporting components/services and report migrations exist; chat mute and group ban flows are present. Friendship “block” status exists in service/types. The broad friendship RLS policy can undermine relationship integrity (B-08). | Reporting/blocking capability is PARTIAL in code; moderation response workflow, report SLAs, abuse handling, and enforcement are not verified. |

### Other deep-check areas

- **Weak networks / retries:** Some realtime hooks reconnect/refetch and AI providers use timeouts/retries. No throttled/offline browser run, interrupted upload, retry duplication, or unsaved-draft recovery was tested. AI fallback currently can return a normal-looking static reply after errors.
- **Devices/PWA:** Manifest and listed icon files exist, but service worker precache includes missing `/logo.png` (B-06). No install prompt, offline cold-start, push permission, 360/390px, tablet, desktop, keyboard-on-screen, or touch-target test ran.
- **Accessibility:** Unit tests include small accessibility helper checks, and some controls have visible labels, focus rings, and reduced-motion classes. No full keyboard-only, screen-reader, zoom, contrast, reduced-motion, or automated axe/WCAG audit ran. A few auth labels are not programmatically connected to inputs.
- **Performance/data scale:** Build emits a 2.92 MB main JS chunk (793 KB gzip) with only a few lazy chunks; route-level splitting is not evident in build output. No repeated-query profiling, large-history pagination/load test, memory/timer leak test, or production index-plan review ran.
- **Operations:** Error boundaries exist at app and selected feature levels, but `ErrorBoundary` currently logs to console only (`ErrorBoundary.jsx:15`) and no external error telemetry/analytics or backup/restore evidence was found. Unit suite is broad but not an end-to-end critical-flow suite; its streak test load failure is in Phase 2.

### Additional security/integrity finding

| ID | Severity | Confidence | Finding | Suggested fix |
|---|---|---|---|---|
| R-01 | High | CONFIRMED in checked-in migrations; deployed status UNVERIFIABLE | Owners can write their own `users_streaks` row and insert/update their own `streak_days` records. Together with client-controlled reward RPC parameters (B-09), a user can potentially forge streak/freeze state and balances without accessing another user's row. | Make these records server-write-only (or restrict writable columns/actions), expose narrowly validated idempotent RPCs, and run direct PostgREST/RPC abuse tests as a normal authenticated user. |

## Phase 6 — User expectations by persona

| Persona | What the source offers | Missing, partial, confusing, or visual-only |
|---|---|---|
| High school student | Sign-up/onboarding, study sessions, AI tutor, planner, streaks/gamification, peer/community areas, report controls. | No verified age/guardian consent flow, youth privacy controls, or localized crisis support. AI policy is prompt-based and request-history-sensitive (B-11); academic integrity and safe-help outcomes have not been tested. Source tutorial is not evidence that the onboarding has been completed successfully. |
| College student | Session notes, flashcards, quizzes, resource Library, planner deadlines, progress, AI help, community and peer tutoring. | No verified citation/source workflows or durable exam/assignment plan that adapts to missed sessions. Tutor endpoint mismatch and planner schema uncertainty affect core flows (B-02, B-03). |
| Working professional | Profile goals/time preferences, planned study sessions, progress tracking, Google Calendar-related integration, mobile/PWA intent. | No verified work-calendar onboarding, recurring-plan resilience, offline draft safety, or robust cross-device performance. AI login asks for Calendar event scope even when logging in (Phase 5). |
| Brand-new user with no data | Signup and onboarding paths exist; Progress uses user queries and shows empty-state copy rather than an obvious fixed demo dataset. | Real account lifecycle/email verification was not run. First-use AI availability depends on the client/function name contract (B-02). No verified diagnostic assessment or step-by-step first study-plan creation was found. Query failure on history can resemble empty progress. |

## Phase 7 — Product improvements (ideas, not defects)

| ID | Idea | Exists now? | User value | Effort |
|---|---|---|---|---|
| I-01 | Guided first-session onboarding that ends with a saved first plan | Tour/guide exists; first-session completion flow is partial | High | M |
| I-02 | Short diagnostic quiz that creates baseline and recommends next topics | No equivalent diagnostic quiz found; manual knowledge-gap entry exists | High | M |
| I-03 | Spaced repetition with scheduling, due queue, and mastery tracking | Flashcards and `flashcard_reviews` exist; end-to-end spaced-review scheduling is not evident | High | M |
| I-04 | Weak-topic targeted practice generated from verified quiz/session outcomes | Weak-area UI exists; automatic evidence-to-practice workflow is partial | High | M |
| I-05 | Exam countdown and linked revision milestones | Planner supports deadlines; countdown/revision linkage is partial | High | S |
| I-06 | Adaptive study plan that reschedules missed work using available time | Planner and suggestions exist; adaptive rescheduling not found | High | L |
| I-07 | Global search across notes, flashcards, resources, courses, and community | Library-scoped search exists; global search not found | Medium | M |
| I-08 | Weekly progress digest with completed work, upcoming goals, and one next action | Progress charts/metrics exist; a generated weekly summary was not found | Medium | S |
| I-09 | Calendar connection as an explicit, optional setup step with scope minimization | Calendar sync exists in source; consent timing/scope needs improvement | Medium | M |

## 1. Summary and launch readiness

**Not ready for launch based on repository evidence.** The most important blockers are the AI client calling an Edge Function name absent from the checked-in function set (deployed status unknown), client-controlled XP/gem and streak state, a friendship policy that permits self-setting `accepted`, the planner client/schema split, and webhook paths that acknowledge processing failures with HTTP 200. Additional launch blockers include unimplemented Terms/Privacy controls, no evident account deletion/export path, nonfunctional remote feedback submission, and failed lint/tests plus multiple dependency advisories. This is a static repository assessment; production configuration and live behavior remain unverified.

## 2. Top 15 actions, ordered

1. **Align AI function names/contracts** and verify authenticated tutor round-trip in staging (B-02).
2. **Make XP/gems server-authoritative**; disallow user updates to reward columns and arbitrary reward RPC values (B-09, B-10).
3. **Protect streak/freeze state** from direct owner writes; make all progression idempotent and server-derived (R-01).
4. **Enforce friendship transitions server-side** and verify friends-only feed privacy using two accounts (B-08).
5. **Correct webhook failure semantics**: persist/retry failures safely; test idempotency, refunds, and out-of-order events (B-13).
6. **Resolve planner schema divergence** and surface every query/write error to users (B-03).
7. **Fix study break render crash** and add a focused test for the notification branch (B-01).
8. **Add rate/cost/body limits to every AI endpoint**, make quotas atomic and fail closed (B-12).
9. **Secure the Socratic policy state** on the server and run red-team prompt/history tests (B-11).
10. **Publish legal/privacy basics** and implement export/account deletion plus age-appropriate consent before onboarding minors (B-07; Phase 5).
11. **Complete feedback delivery** to a durable support/moderation channel and only show success after server confirmation (B-04).
12. **Repair service-worker precache** and test cold offline launch/install/push (B-06).
13. **Implement or remove downgrade control** until cancellation/period-end rules are operational (B-05).
14. **Make CI reliable:** fix lint errors and the streak test import failure, add an effective typecheck and end-to-end smoke tests; clear advisories before release (Phase 2).
15. **Split the main bundle and run a device/accessibility pass** across required widths, keyboard, touch, and screen readers (Phase 2/5).

## 3. Build and runtime errors

- `pnpm install --frozen-lockfile`: PASS; pnpm warns ignored esbuild build scripts.
- Type-check: unavailable; no project script/compiler, `pnpm exec tsc --noEmit` fails because `tsc` is absent.
- `pnpm lint`: FAIL (6 errors, 2 hook-dependency warnings); details in Phase 2.
- `pnpm test`: 334/335 pass; the `useStreak.test.js` test file cannot load a Node ESM import lacking `.js`.
- `pnpm build`: PASS locally; Vite reports 2.92 MB main JS / 793 KB gzip and 328.58 KB CSS; main JS is above its 500 KB warning threshold.
- `pnpm audit`: FAIL, 16 advisories (2 critical, 8 high, 4 moderate, 2 low); version/advisory summary in Phase 2. Re-run before release because registry findings can change.
- No local browser test tooling was found for Playwright or Puppeteer. No Vercel build/deployment/runtime logs were available; therefore no live runtime error claim is made.

## 4. Past bugs status

See the complete status/evidence table under **Phase 4 — Re-check reported past bugs**. It covers each reported regression, including its current source status and any runtime/live-data limitation.

## 5. Broken features

The detailed findings table in **Phase 3 — Trace actions and backend flows** is the broken-features register (IDs B-01–B-13). It includes severity, confidence, file/line evidence, reproduction path, expected/actual behavior, cause, and recommended fix. R-01 is an additional high-severity integrity finding in Phase 5.

## 6. Security, privacy, and data risks

- **High:** reward, streak, and friendship integrity can be undermined by own-row policies and caller-controlled RPC parameters (B-08–B-10, R-01); direct cross-account access remains untested.
- **High:** AI Socratic attempt state trusts client history; one chat endpoint has no handler-level request limit and the other limiter fails open/non-atomically (B-11, B-12).
- **High:** webhook error acknowledgment can suppress retry of unprocessed events (B-13).
- **High trust/compliance:** Terms and Privacy are stubs; no account deletion or export workflow was found; minors' consent and localization need legal/product review.
- **Medium:** service-worker offline cache is compromised by missing asset; resource file allowlists do not validate actual file content (B-06; Phase 5).
- **Unverified:** production RLS effective policies, bucket visibility, Edge Function secrets/configuration, backup restore, CSP/security headers, and third-party data retention.

## 7. Missing expected functions

| ID | Priority | User | Gap | State |
|---|---|---|---|---|
| U-01 | P0 | All | Reliable AI tutor endpoint contract | Partial; local client/function name mismatch (B-02), deployed endpoint unknown |
| U-02 | P0 | Minors and guardians | Age-appropriate consent, clear privacy/terms, account export/deletion | Missing/partial; see Phase 5 |
| U-03 | P1 | All | Durable feedback submission | Local-only dialog; server integration missing (B-04) |
| U-04 | P1 | Paid subscribers | Real downgrade/cancel-at-period-end workflow | Visual notice only (B-05) |
| U-05 | P1 | All planner users | One authoritative planner schema and reliable CRUD/error UI | Partial/at risk (B-03) |
| U-06 | P1 | All AI users | Effective server-side per-user request and cost limits on every AI endpoint | Partial/inconsistent (B-12) |
| U-07 | P1 | Learners requesting guided help | Tamper-resistant Socratic attempt history | Prompt exists; server state is not authoritative (B-11) |
| U-08 | P2 | Offline/mobile users | Cold offline shell and dependable install flow | Partial; missing precache asset (B-06) |
| U-09 | P2 | Community participants | Verified moderation response and enforcement lifecycle | Report/block controls exist; end-to-end workflow unverified |
| U-10 | P2 | New users | Diagnostic baseline plus generated first study plan | No equivalent diagnostic found; knowledge-gap entry is manual |

## 8. Improvements

See **Phase 7 — Product improvements** (I-01–I-09) for existence, user value, and effort ratings.

## 9. Fix roadmap

### Now (release blockers)

- B-01, B-02, B-03, B-08–B-13, R-01.
- Replace legal stubs and define minor privacy/consent/deletion/export policy with counsel.
- Fix build/test quality gates and patch critical/high dependency advisories.

### Next

- Durable feedback integration and real downgrade lifecycle (B-04, B-05).
- PWA cache/offline correction, onboarding first-study path, device/accessibility regression suite.
- Add end-to-end coverage for auth, study completion/material retention, planner CRUD, Library, AI tutor, payments, and report/block flows.

### Later

- Diagnostic quiz, spaced repetition scheduling, adaptive study planning, global search, weekly digest, and calendar-scope improvements (I-01–I-09).
- Performance optimization, pagination/query-plan review, observability and restore drills.

## 10. Coverage and manual test plan

### Checked

- Route definitions and app shell; major workflow components/hooks/services; all discovered Edge Function folders; migration filenames/table references/buckets; environment variable **names only**; relevant schema docs.
- Local frozen install, lint, test, build, and dependency audit.
- Static source paths for auth, planner, progress, study completion/materials, AI, billing/webhook, settings, feedback, community/reporting, streaks/gamification, and PWA assets.
- Checked-in public icon existence. `icon-192.png`, `icon-512.png`, `maskable-192.png`, and `badge-72.png` exist; `public/logo.png` does not. No secrets or `.env` values were printed.

### Not checked / manual steps required

1. **Full source/policy exhaustive verification:** inventory is broad, but not every one of the 150+ leaf source/style modules and every SQL policy was opened and traced. Complete a file-by-file checklist before claiming exhaustive control coverage.
2. **Auth:** In staging, sign up a fresh account, verify/resend email, log in/out, request/reset password, use expired refresh token, and verify protected redirects; deep-link to every route and refresh on it signed in and signed out. Confirm OAuth provider consent and callback URLs.
3. **RLS/storage:** Create two test users and attempt cross-user selects, inserts, updates, deletes, RPC calls, signed URL reads, and storage writes for every table/bucket; specifically test profile reward columns, streak rows, accepted friendships/feed visibility, chat, group membership, planner, and payment rows. Run only in isolated staging with disposable data.
4. **AI safety/cost:** Test fake prior assistant turns, prompt injection, demands for exam answers/full essays, long chats, oversized payloads, concurrent requests, timeout/retry, limiter database failure, and direct calls to each deployed Edge Function. Include distress scenarios with Nigeria-appropriate resources and safeguarding review. Verify per-user spend caps.
5. **Payments:** Use provider test mode to verify success/failure/abandoned checkout, duplicate and out-of-order events, invalid signature, transient DB failure, refund, plan/amount mismatch, period-end downgrade, and replayed webhook. Confirm every acknowledged event is durably processed.
6. **Data retention:** Complete and delete a study session containing note, flashcard, quiz, and uploaded resource; confirm Library still lists and opens all materials and that storage objects have intentional retention/deletion behavior.
7. **Responsive/PWA:** On real or emulated 360px, 390px, tablet, desktop, test light/dark mode, overlap, fixed tutor controls, keyboard covering inputs, touch sizes, install prompt, offline first launch/relaunch, push permission/notification click, and reconnect with unsaved drafts.
8. **Accessibility:** Keyboard-only and screen-reader walkthrough of auth, planner, study/tutor, settings, billing, and community dialogs; test focus return, labels, status announcements, contrast, zoom, and reduced motion.
9. **Operations/performance:** Test Vercel production preview and direct-route refresh; inspect browser/network/Edge Function logs; profile repeated requests and large history; verify telemetry redaction, backups, and a restore drill.
10. **Legal:** Have qualified counsel assess Nigerian NDPA obligations and any other applicable privacy, consumer, education, child-protection, retention, processor, and cross-border transfer requirements before serving minors.

## Remediation follow-up (2026-12-23)

The following repository-level remediations were applied after the static audit:

- **B-01:** Imported the missing `X` icon used by the study-break notification.
- **B-02:** Replaced the nonexistent `ai-chat` invocation with the checked-in `ai-tutor` contract for study sessions and `ai-tutor-chat` for general tutoring. Added request-shape tests. Deployed function availability and live round-trips remain unverified.
- **B-04:** Routed the logout/dashboard feedback dialog through the existing `submitFeedback` service; success is shown only after the service confirms insertion, and failures are surfaced.
- **B-05:** Disabled the unsupported downgrade action and explain that it cannot be processed in-app; subscription cancellation remains unimplemented.
- **B-06:** Replaced the missing `/logo.png` precache entry with `/logo.svg`, versioned the shell cache, and made install-cache failures visible. All eight listed shell assets exist in the production build; a device cold-offline launch remains untested.
- **Progress:** Progress history query failures now produce an error state instead of silently appearing as empty history.
- **Auth/accessibility:** Removed Calendar event permissions from normal Google sign-in/sign-up (the dedicated calendar connection still requests them) and connected login labels to their inputs.
- **Client reliability/quality:** Onboarding lookup failures are surfaced with retry; fixed the Node ESM realtime import, lint failures and hook warnings.
- **Performance:** Route modules, authenticated layout, not-found route, and AI chat are lazy-loaded; achievement icons use a bounded named-icon map instead of importing the whole icon library. The main entry is now 33.86 kB (12.21 kB gzip); the largest production chunk is 440.68 kB, so Vite's 500 kB warning is cleared.
- **Dependencies:** Updated compatible frontend dependency versions and both lockfiles; `pnpm audit` and `npm audit` report no known vulnerabilities.
- **Auth UI:** Sign-in no longer opens fake Terms/Privacy alerts, and signup now uses native form submission/required-field validation with connected field labels. Approved policy documents are still needed before the signup consent can be considered complete.
- **Planner UI:** Mobile day tabs now select the agenda date instead of opening the add dialog; the date picker uses local date keys, the week label matches the Sunday-first grid, and the calendar filter works. Removed the inert Focus control.
- **Billing UI:** Disabled paid-plan checkout while the displayed paid prices remain explicitly marked as unconfirmed.
- **Community UI:** Made Friend Picker actions keyboard-accessible and added visible, retryable friend-load errors and visible chat-creation failures.
- **Gamification UI:** Added button semantics, Enter/Space activation, and visible keyboard focus for interactive badge cards.
- **Planner data state:** Planner now surfaces failures from any required session/deadline/protected-time/recurring query and clears stale data rather than rendering an incomplete calendar as authoritative.
- **Study history:** Detail fetch exceptions no longer leave the screen loading indefinitely; the error has Retry, clickable timeline notes support keyboard use, and history-origin note navigation returns to its history item.

Verification after these changes: `pnpm lint` passed; `pnpm test` passed all 346 tests; `pnpm build` passed without a chunk-size warning; `git diff --check` passed; service-worker syntax and precache paths passed local checks. Browser/device, staging, and production checks remain outstanding.

Latest continuation verification: `pnpm lint` passed; `pnpm test` passed all 347 tests (including the new planner partial-failure test); `pnpm build` passed without a chunk-size warning; `git diff --check` passed.

Still requiring owner/backend/legal or live-environment work: approved Terms and Privacy documents and age/guardian policy; account export/deletion; the planner schema split and other backend findings (B-03, B-08–B-13, R-01); a real downgrade workflow; and browser/device, accessibility, staging and production checks listed above. No legal text or backend behavior was fabricated as part of this frontend remediation.



