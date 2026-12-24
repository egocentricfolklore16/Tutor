# Hyper Tutor QA, Security, UX and Product Audit

**Audit date:** 2026-12-23  
**Scope:** Repository review plus local commands. No live Supabase account, Vercel deployment, payment provider, browser/device farm, or production user data was accessed. Live-backend statements later in this report are based on the operator's supplied description and have not been independently queried.
**Status:** Static code audit and selected code fixes complete; migration is unapplied; live/session/device verification remains outstanding.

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
- [x] SQL migrations enumerated: `002_study_sessions.sql` through `033_word_resources_support.sql` (including both `025_*` files); `migrations/033_pwa_and_notifications.sql`, `034_planner_upgrade.sql`, dated migrations `20250510000000` through `20261121000000`, `feedback_system_functions.sql`, `tests/notifications_test.sql`, and the new unapplied `20261223182900_lock_down_rewards_and_streaks.sql`. There are duplicate/out-of-order numbering and distinct migration directories; deployment history is not available locally.
- [x] Tables referenced by client or SQL include: `Study`, `profiles`, `study_notes`, `study_flashcards`, `resources`, `session_notes`, `session_flashcards`, `session_resources`, `session_quizzes`, `session_quiz_questions`, `session_quiz_attempts`, `study_session_logs`, `study_history`, `study_pomodoros`, `daily_session_tracking`, `users_streaks`, `streak_days`, `streak_slipping`, `user_preferences`, `ai_conversations`, `ai_messages`, `ai_tutor_requests`, `study_plans`, `study_plan_milestones`, `study_plan`, `library_resources`, `knowledge_gaps`, `ai_notes`, `ai_token_usage`, `ai_error_log`, `plans`, `payments`, `subscriptions`, `user_subjects`, `planner_recurrence_rules`, `planner_activities`, `planner_occurrence_overrides`, `planner_reminders`, `time_blocks`, `deadlines`, `recurring_sessions`, `notification_preferences`, `push_subscriptions`, `notification_log`, `in_app_notifications`, `conversations`, `conversation_participants`, `conversation_mutes`, `messages`, `message_reactions`, `pinned_messages`, `message_reports`, `friendships`, `peer_tutor_profiles`, `match_requests`, `study_groups`, `study_group_members`, `study_group_join_requests`, `study_group_bans`, `study_group_invites`, `group_study_sessions`, `group_study_session_participants`, `study_rooms`, `community_profiles`, `activity_events`, `activity_cheers`, `community_reports`, `forum_posts`, `forum_answers`, `forum_votes`, `forum_reports`, `feedback`, `feedback_replies`, `feedback_votes`, `feedback_rewards`, `feedback_prompts`, `feedback_prompt_events`, `user_feedback_state`, `flashcard_reviews`, `milestone_claims`, `xp_history`, `study_reward_activity` (new migration), `study_reward_daily_totals` (new migration).
- [x] Storage buckets: `resources`, `user-images` (from migrations); policies in source are inspected in phase 5. Live bucket existence/configuration remains unverified.
- [x] Client/public environment names found: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_PAYSTACK_PUBLIC_KEY`, `VITE_SITE_URL`, `VITE_VAPID_PUBLIC_KEY`. Edge Function names: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `AI_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `OPENAI_MODEL`, `GROQ_MODEL`. Only variable names were inspected; `.env` values were not printed or copied. `.env.example` currently declares only the first three names above.
- [x] Supporting inventory read: `docs/live-schema.json`, `docs/frontend-db-mismatches.md`, `README.md`. The mismatch document makes claims against a different/live schema snapshot; those claims are not treated as independently confirmed live behavior.

**Inventory limitation:** Route, subsystem, function, migration, table-reference, bucket, and environment-name inventories were collected. This was not a literal open-and-review of every leaf component and every SQL policy; detailed source tracing prioritized connected user flows and high-risk code. The report calls out the resulting coverage gaps rather than treating unreviewed code or production state as verified.

## Phase 2 — Run

| Check | Result | Evidence |
|---|---|---|
| Install | **PASS** | `pnpm install --frozen-lockfile`; lockfile unchanged; 333 packages linked. pnpm warned that `esbuild@0.28.2` build scripts were ignored. |
| Type-check | **NOT AVAILABLE** | No `typecheck`/`check` script and no TypeScript compiler dependency in `package.json`; `pnpm exec tsc --noEmit` fails: `Command "tsc" not found`. `tsconfig.json` allows JS but sets `checkJs: false`, so it is not an effective JS typecheck. |
| Lint | **PASS WITH WARNINGS** | `pnpm lint`: 0 errors, 2 pre-existing React hook dependency warnings (`src/app/AITutorContext.jsx:442` and `src/components/Study/studyEnviron/ChatHistoryDrawer.jsx:115`). Six lint errors found in the initial run were corrected, including optional storage catches, an unused state value/argument, and empty catches. |
| Tests | **PASS** | `pnpm test`: 344 tests, 344 pass, 0 fail. The prior Node ESM import failure was fixed by adding the explicit `.js` extension in `src/lib/realtime/index.js`. |
| Production build | **PASS WITH WARNING** | `pnpm build` with Vite 7.3.6: 2,721 modules transformed. Main JS is 2,926.24 kB (794.71 kB gzip); CSS 328.58 kB (48.48 kB gzip). Main chunk exceeds Vite's 500 kB warning threshold. Only `HelpLauncher`, `LumoGuide`, and `ChatHistoryDrawer` are separate JS chunks in this build. |
| Dependency audit | **FAIL** | `pnpm audit`: 16 vulnerabilities (2 critical, 8 high, 4 moderate, 2 low), as resolved from the package registry on audit date. Highest risks: `vite` resolved 7.3.6 (critical advisory patched at 7.3.8); `react-router` resolved 7.18.4 (two high advisories patched at 7.18.5); `cross-spawn` under ESLint <7.1.1 (critical, dev-tool chain); `zod` resolved 4.6.5 (high, patched at 4.6.6). Additional advisories affect `launch-editor`/Vite, `parse5` through `rehype-katex`, `es-toolkit` through Recharts, `semver`, and KaTeX. Full packages/advisories are visible in the command result; upgrade within compatible ranges and rerun audit before release. |

**Install/test caveats:** Install did not modify tracked files other than this report. Test execution is local Node-only; no test drives a browser, external provider, live RLS, or payment endpoint.

## Phase 3 — Trace actions and backend flows

Source-level flows were followed from route/UI to handlers and Supabase or Edge Function calls for authentication, planner CRUD, study-session completion/material persistence, AI tutor, feedback, billing/payment, settings, notifications, community/friendship, progress, and gamification. Where the source points to a table/function whose deployed state is unknown, the report distinguishes the local-code fact from live impact. No browser clicks or production requests were made.

### Confirmed or suspected broken flows

| ID | Severity | Confidence | Feature / evidence | Steps and expected vs actual | Cause and suggested fix |
|---|---|---|---|---|---|
| B-01 | High | FIXED in code; runtime trigger untested | Study break notification in `src/components/Study/studyEnviron/StudyEnvironment.jsx:473`. | The dismiss button referenced an unimported `X`; it is now imported. Verify by reaching the break notification in a browser. |
| B-02 | High | NOT A LIVE ISSUE per operator; repository inventory mismatch remains | `src/lib/aiTutor.js:16` invokes `ai-chat`; no matching function source folder is checked in, but the operator reports `ai-chat` is deployed. | Live availability has been operator-confirmed, not independently tested here. | Sync the deployed function source/configuration into the repository before future deployments; do not redeploy from this checkout until reconciled. |
| B-03 | High | NOT A LIVE SCHEMA ISSUE per operator; CRUD UNVERIFIED | `src/hooks/usePlanner.js` uses `deadlines`, `time_blocks`, and `recurring_sessions`; local migrations define a different planner schema. Operator says app tables exist live. | Existence does not prove planner data saves/loads; exercise create/edit/delete and week view with test data. | Reconcile checked-in migrations/docs to live schema; no client or migration change made based on unverified names. |
| B-04 | Medium | FIXED in code; server behavior not live-tested | Feedback UI now calls the existing `submitFeedback` service rather than displaying a local-only success. | Submit online and offline; verify server receipt and that failed sends display an error/draft rather than success. |
| B-05 | High | MITIGATED in UI; feature still unavailable | Billing no longer presents a success-shaped TODO; downgrade control is disabled and says no change was made. | A real downgrade/cancel flow remains unsupported in the app. Add server-backed lifecycle only after product/payment rules are confirmed. |
| B-06 | Medium | FIXED in code; offline behavior not device-tested | `public/sw.js` no longer precaches absent `/logo.png`, and no longer silently swallows `cache.addAll` failure. | Install/cold-start offline and inspect service-worker install/cache state. An unavailable core asset now rejects installation; user-facing diagnostic behavior is not verified. |
| B-07 | Medium | CONFIRMED | Terms/privacy link buttons, `src/components/Auth/LoginForm.jsx:215`. | Click Terms or Privacy Policy. Expected readable legal documents; actual browser alert says each is “to be implemented.” | Publish and link current legal documents before collecting account data, with minor-specific consent language reviewed by counsel. |
| B-08 | High | CLOSED in live database per operator; old local migration is stale | Friendship RLS source at `supabase/migrations/20250523000000_leaderboard.sql:17–22` is not authoritative for the live database. | Operator reports self-acceptance is blocked. No cross-account test performed here. | Sync the live policy into migrations and add a two-account regression test; do not reapply the old migration. |
| B-09 | High | Direct reward RPC access CLOSED in live DB per operator; XP farming remained open | Local old reward/completion SQL does not match the reported live lockdown. The new unapplied migration adds tracked-time completion and per-day study reward ceilings. | Operator reports permission revocation is in place; this checkout does not prove it. New policy requires at least 10 server-measured active minutes per session and caps study rewards at 200 XP/20 gems per user-local cutoff day. | Review migration against live schema, then manually complete a 10-minute session and verify XP/gems/streak plus early-completion and daily-cap behavior. |
| B-10 | High | CLOSED in live database per operator; old local policy is stale | `supabase/005_profiles.sql` grants broader row-level writes in this repository's historical migration. Operator says reward columns are already protected live. | Not independently tested. | Sync the current column-level/write policy; no live query was run. |
| B-11 | High | SUSPECTED | Socratic enforcement: `supabase/functions/ai-tutor-chat/index.ts:35–70`, `supabase/functions/ai-tutor/strictnessRules.ts:3–29`, and prompt logic in `supabase/functions/ai-tutor-chat/prompt.ts:29–90`. The request-supplied conversation history contributes to the attempt count. | Submit fabricated prior assistant/user turns followed by a request for a full answer. Expected only real tutor turns to count toward relaxation; actual server counts client-supplied history, so a client can potentially satisfy the attempt threshold without real guidance. Model-policy bypass itself was not executed. | Track/validate conversation turns server-side, don't trust caller-provided assistant messages for policy state, and add adversarial policy tests. Treat prompt rules as guidance, not a hard answer filter. |
| B-12 | High | PARTIALLY OPEN per operator | Repository limiter `supabase/functions/ai-tutor/rateLimit.ts:1–24` fails open and uses a non-atomic check/insert. Operator reports deployed AI chat is limited to 30/10 minutes, with those same failure/concurrency weaknesses. | Do not infer the remote function implementation from this checkout. Load-test simultaneous calls and simulate quota-store errors in staging. | Use an atomic server-side quota and a safe degraded mode across every AI route. |
| B-13 | High | FIXED in live database per operator; old local source is stale | Local `paystack-webhook/index.ts:107–116` returns 200 on catch; operator reports the deployed webhook has been fixed. | No provider event was sent. | Sync deployed source before future function deployments; verify durable processing, retries, and duplicates in provider test mode. |

### Other traced behavior

- Authentication: `src/App.jsx` bootstraps the Supabase session, has auth-state handling and guarded route branches. `LoginForm.jsx` wires password login, password reset, confirmation resend, and Google OAuth; provider configuration, email delivery, expired-token behavior, and deep-link refresh were not exercised. “Remember me” calls `getSession` then `setSession` with the same tokens, so it does not select a distinct persistence policy.
- Study-session completion/materials: client hooks and session materials are now wired to `complete_study_session_v2`; the unapplied migration is needed for tracked time, capped rewards, streak updates, and material retention. No live transaction or Library-retention test was run.
- Progress: `src/components/Progress/Progress.jsx:30–58` queries user sessions, history, and resource count rather than hardcoding starter metrics. History query errors now take the visible error path rather than silently omitting completed sessions; no fresh-account/live-data verification was possible.
- Settings: preference inputs update local form state and “Save All Settings” writes profile preferences; dark mode toggles through the same component on mobile and desktop in source. No mobile browser test; accessibility preferences are not confirmed to affect all components.
- Chat scroll code in `src/components/Study/studyEnviron/AITutorChat.jsx:119–156` requests scrolling on new messages and respects the user's position; visual/browser behavior remains untested.
- Asset URL sanitization helpers are used in visible resource/chat-link render paths; no `dangerouslySetInnerHTML` matches were found in `src`. This static result is not a full XSS penetration test.

## Phase 4 — Re-check reported past bugs

| Reported bug | Status | Evidence / qualification |
|---|---|---|
| Planner rejects 100 hours | UNVERIFIABLE (requirement ambiguous) | `PlannerActivityModal.jsx:284–289,535–536` caps an individual activity at 720 minutes (12 hours); a 100-hour single session is rejected. That is consistent with the activity-duration guard, but the expected unit/use case behind the original report is unknown. Settings caps weekly study hours at 80 (`Settings.jsx:154`), so 100 is not accepted there either. |
| Planner allows a past date/time | FIXED in current form validation; server-side validation UNVERIFIABLE | `PlannerActivityModal.jsx:279–281` rejects selected activity start times earlier than now. No direct API/database test was possible; deadline semantics may differ. |
| Planner sessions missing from weekly calendar | UNVERIFIABLE / schema risk | Planner renders fetched activities and group sessions (`Planner.jsx:48–74`), but its client/schema divergence is documented in B-03. No live rows or browser calendar were available. |
| Progress shows placeholder data for new users | UNVERIFIABLE | Progress queries user-scoped `Study`, `study_history`, and `session_resources` (`Progress.jsx:30–58`) and has empty-state text; no fabricated placeholder dataset is evident in the inspected component. History query errors now cause the page to show its error state; a real new-user account was unavailable. |
| Side menu keeps Home active after dashboard navigation | FIXED in source | `src/app/Layout.jsx:50–67` derives current navigation state from the current pathname, including Dashboard and `/`; runtime route transitions were not browser-tested. |
| Study environment `isToolsOpen is not defined` | FIXED in checked-in source | No `isToolsOpen` occurrence exists under `src`; cannot verify a deployed stale bundle. |
| Duplicate orange/red AI buttons | UNVERIFIABLE | Source contains multiple tutor entry points/components, but no visual runtime at relevant breakpoints was exercised to establish whether two controls are simultaneously visible or duplicates. |
| Widgets overlap timer and “Add” button | UNVERIFIABLE | Requires viewport/render testing at specified sizes; no browser/device test ran. |
| AI Tutor button and side panel scroll instead of staying fixed | UNVERIFIABLE | No visual inspection/browser test; source alone does not establish computed positioning or stacking behavior. |
| Chat does not auto-scroll | FIXED in source, runtime UNVERIFIABLE | Scroll-to-bottom logic and new-message effects are present in `AITutorChat.jsx:119–156`; actual behavior with streaming/long chats was not exercised. |
| Settings listed in two menus | FIXED / responsive duplication appears intentional | Navigation state is pathname-based; both desktop sidebar and mobile bottom navigation can define Settings as responsive alternatives. No screenshot was captured to verify viewport visibility. |
| Dark mode not switching on mobile | UNVERIFIABLE | Settings has a shared dark-mode state/toggle; no mobile device/browser render was available. |
| “Give us feedback” does not work | FIXED in code; runtime/live write unverified | Dialog now submits through the existing feedback service and only shows success when it returns `success: true`; failures are shown and drafts handled by that service. See B-04. |
| Streak shows 0d or wrong fire icons | UNVERIFIABLE | `StudyStreak.jsx` distinguishes loading/error states and renders status-dependent icons, but current/longest streak computation and timezone behavior require live user data. |
| Study room join says “Study room not found or closed” | UNVERIFIABLE | Room/group client and schema are present, but no authenticated room, production schema, or join attempt was available. |
| App not rendering on Vercel | UNVERIFIABLE | Local production build passes. No Vercel deployment, project settings, runtime logs, or deep-link refresh test was accessed. |

## Phase 5 — Deep checks (static evidence only)

### Security, privacy, payments, and integrity

| Area | Finding / evidence | Assessment |
|---|---|---|
| Authentication | `App.jsx` has route gating/session bootstrap; password login, password reset, confirmation resend, and OAuth handlers are present. OAuth requests Google Calendar event scope from the shared login handler (`LoginForm.jsx:105–122`), which appears broader than authentication alone. | Flow existence CONFIRMED; email verification, refresh-token expiry, redirect allowlists, provider configuration, and least-privilege consent UNVERIFIABLE without Supabase config/account. Confirm whether calendar scope is required at login; request it only when the user connects calendar. |
| RLS and cross-account isolation | Historical migrations contain ownership policies for profiles, study records/materials, billing reads, notifications, planner tables, groups, chat, and reports. The operator reports live friendship acceptance and profile reward writes are already blocked, and streak writes are now locked down. | No two-account live test was performed. Historical migrations are not authoritative for production; reconcile them with live `pg_policies` and do not rerun old SQL from this repository. |
| Storage | `resources` bucket is private, configured to 10 MB and an allowlist of document/image/text MIME types in `033_word_resources_support.sql:4–34`; upload/read/delete paths are scoped under the authenticated user's UUID in `003_study_tools.sql:52–70`. `user-images` operations are similarly folder-scoped in `008_user_profile_images.sql:7–20`. | Source rules are reasonably scoped; deployed bucket policies, object ownership, signed URL expiry, content sniffing, and uploaded-file malware handling are UNVERIFIABLE. MIME allowlists do not validate file contents. |
| Edge Function auth/input | The operator reports `ai-chat` is deployed and limited to 30/10 minutes, but fails open if checking fails and has a concurrent-request race. The checked-in `ai-tutor-chat` source does not prove that deployed implementation. | Treat deployment as source-of-truth pending sync. Validate every service-role function's auth, body limits, and quota in staging. |
| AI safety / minors | Both AI prompt paths ask for Socratic responses and compassionate distress handling (`ai-tutor/systemPrompt.ts:60`; `ai-tutor-chat/prompt.ts:112`). The 988 reference is US-specific, while the app targets users including Nigeria; no locale-aware support directory or tested escalation flow is evident. Guardrails are prompt-based and request history is client-controlled (B-11); prompt injection, harmful-answer refusal, long-context behavior, retries, and model output were not exercised. | Do not treat prompt text as a hard safeguard. Add locale-aware crisis resources and human-reviewed safeguarding policy for minors; evaluate adversarial prompts with explicit expected outcomes and provider-independent fallback behavior. |
| Payments | Checked-in webhook verifies HMAC-SHA512 over raw body and shared processing checks server-side plan/amount. Operator reports deployed webhook failure handling is fixed. | No provider test-mode events were sent; local source and live implementation need reconciliation. Downgrade UI is now explicitly disabled pending a real server-backed flow. |
| XP, gems, streaks | Operator reports direct reward and streak-row writes have been revoked. This code now avoids client-provided XP/gem amounts, direct profile reward fallback, and direct client streak updates. The unapplied migration provides `complete_study_session_v2`: 10 tracked active minutes minimum, up to 50 XP/5 gems per session, and daily study-reward ceilings of 200 XP/20 gems; it records streak activity only during successful completion. It anchors the timezone at the first valid tracked session and exposes the anchored zone to streak display. | Implementation is NOT active until the migration is reviewed/applied by the operator. Initial timezone is taken from the profile at first tracked session; later browser/profile timezone changes do not change streak/reward cutoff. Server timer measures active-tab heartbeat intervals, not attention; network loss can undercount active time. The cap applies to session rewards, not every reward source. Manual live exercise remains required. |
| Materials retention | Migration 029 explicitly changes `session_notes`, `session_flashcards`, `session_resources`, and `session_quizzes` foreign keys to `ON DELETE SET NULL`; Library queries those tables (`Library.jsx:197–212`). Session completion also creates `study_history` before deleting the active `Study` row. | Intended completion/deletion retention is CONFIRMED in checked-in source; actual migration deployment and storage object cleanup/retention are UNVERIFIABLE. Legacy tables `study_notes`, `study_flashcards`, and `resources` still cascade on Study deletion (`003_study_tools.sql:1–23`) and should not be confused with the `session_*` library records. |
| XSS / content | No `dangerouslySetInnerHTML` matches in `src`; resource/chat links use `sanitizeUrl` in key render paths. | Static review only; no payload execution, Markdown library audit, URL scheme fuzzing, upload scanning, or CSP/header validation. |
| Privacy and legal | Login terms/privacy controls explicitly say “to be implemented” (B-07). Settings Privacy offers deletion of AI chat history only (`Settings.jsx:150,164–175`); no account deletion or user data export flow was found in the inspected source. | High trust/compliance gap for a product serving minors. Add clear retention/processor disclosures, consent/guardian process as applicable, export, deletion, and age-appropriate privacy controls. Obtain Nigerian NDPA advice from qualified counsel; this audit is not legal advice. |
| Community safety | Reporting components/services and report migrations exist; chat mute and group ban flows are present. Friendship “block” status exists in service/types. | Reporting/blocking capability is PARTIAL in code; moderation response workflow, report SLAs, abuse handling, and enforcement are not verified. Operator reports self-acceptance is blocked live (B-08). |

### Other deep-check areas

- **Weak networks / retries:** Some realtime hooks reconnect/refetch and AI providers use timeouts/retries. No throttled/offline browser run, interrupted upload, retry duplication, or unsaved-draft recovery was tested. AI fallback currently can return a normal-looking static reply after errors.
- **Devices/PWA:** Manifest and listed icons exist. Service worker no longer references missing `/logo.png` and fails visibly if core precache fails (B-06). No install prompt, offline cold-start, push permission, 360/390px, tablet, desktop, keyboard-on-screen, or touch-target test ran.
- **Accessibility:** Unit tests include small accessibility helper checks, and some controls have visible labels, focus rings, and reduced-motion classes. No full keyboard-only, screen-reader, zoom, contrast, reduced-motion, or automated axe/WCAG audit ran. A few auth labels are not programmatically connected to inputs.
- **Performance/data scale:** Build emits a 2.92 MB main JS chunk (793 KB gzip) with only a few lazy chunks; route-level splitting is not evident in build output. No repeated-query profiling, large-history pagination/load test, memory/timer leak test, or production index-plan review ran.
- **Operations:** Error boundaries exist at app and selected feature levels, but `ErrorBoundary` currently logs to console only (`ErrorBoundary.jsx:15`) and no external error telemetry/analytics or backup/restore evidence was found. Unit suite is broad but not an end-to-end critical-flow suite; its streak test load failure is in Phase 2.

### Additional security/integrity finding

| ID | Severity | Confidence | Finding | Suggested fix |
|---|---|---|---|---|
| R-01 | High | ADDRESSED IN PROPOSED MIGRATION; NOT LIVE-VERIFIED | The operator reports direct `users_streaks` writes are now denied. The new unapplied migration creates a read-only own-row policy, revokes direct streak-mutator RPC access, provides an atomic freeze-purchase RPC, and anchors timezone on first valid tracked session. Streak display reads that anchor, so later browser/profile timezone changes cannot shift date keys. | Review/apply only after reconciling live schema/function signatures; verify that timezone remains stable after browser timezone/profile changes, and test completion and freeze purchase as an authenticated user. |

## Phase 6 — User expectations by persona

| Persona | What the source offers | Missing, partial, confusing, or visual-only |
|---|---|---|
| High school student | Sign-up/onboarding, study sessions, AI tutor, planner, streaks/gamification, peer/community areas, report controls. | No verified age/guardian consent flow, youth privacy controls, or localized crisis support. AI academic-integrity behavior has not been tested. Source tour is not evidence that onboarding completed successfully. |
| College student | Session notes, flashcards, quizzes, resource Library, planner deadlines, progress, AI help, community and peer tutoring. | No verified citation/source workflow or adaptive missed-session plan. Live AI deployment and planner table existence were reported, but message and CRUD interactions remain untested (B-02, B-03). |
| Working professional | Profile goals/time preferences, planned study sessions, progress tracking, Google Calendar-related integration, mobile/PWA intent. | No verified work-calendar onboarding, recurring-plan resilience, offline draft safety, or robust cross-device performance. AI login asks for Calendar event scope even when logging in (Phase 5). |
| Brand-new user with no data | Signup and onboarding paths exist; Progress uses user queries and shows empty-state copy rather than an obvious fixed demo dataset. | Real account lifecycle/email verification was not run. Live AI availability was reported but not independently verified (B-02). No diagnostic assessment or verified first-study-plan flow was found. |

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

**Not ready for launch based on repository evidence.** Critical live integrity gaps (direct reward/streak writes, friendship self-acceptance, and webhook error handling) are reported fixed by the operator, not independently verified. The implementation in this checkout now addresses selected frontend failures, but XP/streak hardening depends on an unapplied migration that has not been validated against the actual live schema. Remaining blockers include unverified RLS/auth/payment/AI behavior, incomplete privacy and account lifecycle features, no actual downgrade workflow, and failed lint/tests plus dependency advisories from the prior audit run. This checkout and production may differ substantially; reconcile sources before deployment.

## 2. Top 15 actions, ordered

1. **Reconcile the repository with production** before any migration/function deployment; do not replay old migrations.
2. **Review and validate the new rewards/streak migration** against a current staging schema before applying; it is not safe to assume local schema compatibility.
3. **Apply and verify the anchored-timezone path** in the proposed migration before calling streak integrity fully addressed (R-01).
4. **Complete a real study session after migration** and verify XP, gems, streak, early completion rejection, daily cap, freeze purchase, and Library retention.
5. **Exercise live AI** (deployed `ai-chat`) including simultaneous calls and quota-store failure; operator reports a 30/10-minute limit with fail-open/race weaknesses (B-12).
6. **Verify reported live fixes** for friendship acceptance, reward profile writes, and webhook failures with targeted authenticated/provider test-mode attempts (B-08, B-10, B-13).
7. **Test planner CRUD and week calendar** against the live tables the operator says exist; reconcile migration/client schema documentation (B-03).
8. **Implement actual subscription downgrade/cancel-at-period-end** or keep the clearly disabled UI until product/payment rules are ready (B-05).
9. **Publish legal/privacy basics** and implement export/account deletion plus age-appropriate consent with counsel review (B-07; Phase 5).
10. **Harden AI quota and safety controls**, including atomic limits and adversarial tutor evaluation (B-11, B-12).
11. **Make CI reliable:** address the two remaining lint warnings and advisories, add typechecking and critical-flow integration coverage (Phase 2).
12. **Run responsive/accessibility and PWA/offline checks** across required widths, keyboard, touch, screen readers and weak networks.
13. **Retest feedback delivery** against a real backend response and ensure failure UX/draft handling is correct (B-04).
14. **Retest the break notification** branch in a running browser (B-01).
15. **Profile and split the oversized main bundle**, add external error reporting, backup restore verification, and a moderation response process.

## 3. Build and runtime errors

- `pnpm install --frozen-lockfile`: PASS; pnpm warns ignored esbuild build scripts.
- Type-check: unavailable; no project script/compiler, `pnpm exec tsc --noEmit` fails because `tsc` is absent.
- `pnpm lint`: PASS with 2 React hook dependency warnings; details in Phase 2.
- `pnpm test`: PASS, 344/344.
- `pnpm build`: PASS locally; Vite reports 2.93 MB main JS / 795 KB gzip and 328.58 KB CSS; main JS is above its 500 KB warning threshold.
- `pnpm audit`: FAIL, 16 advisories (2 critical, 8 high, 4 moderate, 2 low); version/advisory summary in Phase 2. Re-run before release because registry findings can change.
- No local browser test tooling was found for Playwright or Puppeteer. No Vercel build/deployment/runtime logs were available; therefore no live runtime error claim is made.

## 4. Past bugs status

See the complete status/evidence table under **Phase 4 — Re-check reported past bugs**. It covers each reported regression, including its current source status and any runtime/live-data limitation.

## 5. Broken features

The detailed findings table in **Phase 3 — Trace actions and backend flows** is the broken-features register (IDs B-01–B-13). It includes severity, confidence, file/line evidence, reproduction path, expected/actual behavior, cause, and recommended fix. R-01 is an additional high-severity integrity finding in Phase 5.

## 6. Security, privacy, and data risks

- **High, operator-reported resolved:** live reward-column writes, direct streak writes, self-accepting friendships, and webhook failure acknowledgment have been corrected (B-08–B-10, B-13); no independent live test was performed.
- **High:** study XP farming is addressed in the proposed but unapplied migration; tracked-time enforcement and daily cap are not active until that change is safely reconciled and applied (B-09/R-01).
- **High:** AI Socratic attempt state trusts client history in checked-in sources; operator-reported `ai-chat` quota remains fail-open/non-atomic (B-11, B-12).
- **High trust/compliance:** Terms and Privacy are stubs; no account deletion or export workflow was found; minors' consent and localization need legal/product review.
- **Medium:** service-worker precache manifest is corrected but offline install behavior is untested; resource file allowlists do not validate actual file content (B-06; Phase 5).
- **Unverified:** production RLS effective policies, bucket visibility, Edge Function secrets/configuration, backup restore, CSP/security headers, and third-party data retention.

## 7. Missing expected functions

| ID | Priority | User | Gap | State |
|---|---|---|---|---|
| U-01 | P0 | All | Reliable AI tutor endpoint contract | Operator reports deployed `ai-chat`; repository function source differs and remote round-trip remains unverified (B-02) |
| U-02 | P0 | Minors and guardians | Age-appropriate consent, clear privacy/terms, account export/deletion | Missing/partial; see Phase 5 |
| U-03 | P1 | All | Durable feedback submission | Implemented against existing feedback service; server write/runtime unverified (B-04) |
| U-04 | P1 | Paid subscribers | Real downgrade/cancel-at-period-end workflow | Control is disabled with explanatory text; actual downgrade remains unsupported (B-05) |
| U-05 | P1 | All planner users | One authoritative planner schema and reliable CRUD/error UI | Partial/at risk (B-03) |
| U-06 | P1 | All AI users | Effective server-side per-user request and cost limits on every AI endpoint | Partial/inconsistent (B-12) |
| U-07 | P1 | Learners requesting guided help | Tamper-resistant Socratic attempt history | Prompt exists; server state is not authoritative (B-11) |
| U-08 | P2 | Offline/mobile users | Cold offline shell and dependable install flow | Precache manifest corrected; actual install/offline behavior unverified (B-06) |
| U-09 | P2 | Community participants | Verified moderation response and enforcement lifecycle | Report/block controls exist; end-to-end workflow unverified |
| U-10 | P2 | New users | Diagnostic baseline plus generated first study plan | No equivalent diagnostic found; knowledge-gap entry is manual |

## 8. Improvements

See **Phase 7 — Product improvements** (I-01–I-09) for existence, user value, and effort ratings.

## 9. Fix roadmap

### Now (release blockers)

- Reconcile production schema/source before rollout; review and stage-test the unapplied rewards/streak migration. Do not apply it to live based only on this report.
- Verify operator-reported fixes B-08, B-10, B-13; test deployed AI quota fail-open/concurrency (B-12).
- Replace legal stubs and define minor privacy/consent/deletion/export policy with counsel.
- Clear the two remaining lint warnings and patch critical/high dependency advisories.

### Next

- Verify feedback integration at runtime (B-04); implement real downgrade lifecycle (B-05).
- Verify PWA offline behavior, improve the onboarding first-study path, and run device/accessibility regression suite.
- Add end-to-end coverage for auth, study completion/material retention, planner CRUD, Library, AI tutor, payments, and report/block flows.

### Later

- Diagnostic quiz, spaced repetition scheduling, adaptive study planning, global search, weekly digest, and calendar-scope improvements (I-01–I-09).
- Performance optimization, pagination/query-plan review, observability and restore drills.

## 10. Coverage and manual test plan

### Checked

- Route definitions and app shell; major workflow components/hooks/services; discovered Edge Function folders; migration filenames/table references/buckets; environment variable **names only**; relevant schema docs.
- Local frozen install, lint, test, build, and dependency audit.
- Static source paths for auth, planner, progress, study completion/materials, AI, billing/webhook, settings, feedback, community/reporting, streaks/gamification, and PWA assets, including selected fixes made after the initial audit.
- Checked-in public icon existence. `icon-192.png`, `icon-512.png`, `maskable-192.png`, and `badge-72.png` exist; `public/logo.png` does not. No secrets or `.env` values were printed.

### Not checked / manual steps required

1. **Live schema and RLS:** Live facts in this report are operator-reported and were not independently queried. Reconcile current function signatures, columns, policies, and deployed Edge Function sources with the repository before rollout; never re-run historical migrations blindly.
2. **Auth:** In staging, sign up a fresh account, verify/resend email, log in/out, request/reset password, use expired refresh token, and verify protected redirects; deep-link to every route and refresh on it signed in and signed out. Confirm OAuth provider consent and callback URLs.
3. **RLS/storage:** In isolated staging, create two test users and attempt cross-user selects, inserts, updates, deletes, RPC calls, signed URL reads, and storage writes for each table/bucket; specifically test protected reward columns, streak rows, accepted friendships/feed visibility, chat, groups, planner, and payment rows. Operator reports some live policies are already fixed; still independently verify.
4. **AI safety/cost:** Test fake prior assistant turns, prompt injection, demands for exam answers/full essays, long chats, oversized payloads, concurrent requests, timeout/retry, limiter database failure, and direct calls to each deployed Edge Function. Include distress scenarios with Nigeria-appropriate resources and safeguarding review. Verify per-user spend caps.
5. **Payments:** Use provider test mode to verify success/failure/abandoned checkout, duplicate and out-of-order events, invalid signature, transient DB failure, refund, plan/amount mismatch, period-end downgrade, and replayed webhook. Confirm every acknowledged event is durably processed.
6. **Data retention:** Complete and delete a study session containing note, flashcard, quiz, and uploaded resource; confirm Library still lists and opens all materials and that storage objects have intentional retention/deletion behavior.
7. **Responsive/PWA:** On real or emulated 360px, 390px, tablet, desktop, test light/dark mode, overlap, fixed tutor controls, keyboard covering inputs, touch sizes, install prompt, offline first launch/relaunch, push permission/notification click, and reconnect with unsaved drafts.
8. **Accessibility:** Keyboard-only and screen-reader walkthrough of auth, planner, study/tutor, settings, billing, and community dialogs; test focus return, labels, status announcements, contrast, zoom, and reduced motion.
9. **Operations/performance:** Test Vercel production preview and direct-route refresh; inspect browser/network/Edge Function logs; profile repeated requests and large history; verify telemetry redaction, backups, and a restore drill.
10. **Legal:** Have qualified counsel assess Nigerian NDPA obligations and any other applicable privacy, consumer, education, child-protection, retention, processor, and cross-border transfer requirements before serving minors.

### Changes made after the initial audit

The study break icon import, feedback submission/error states, explicit disabled downgrade UX, service-worker precache error handling, progress-history error handling, server-authoritative study completion/freeze purchase client paths, anchored timezone reads, and Node-compatible realtime import were updated in this checkout. Focused test updates were added. The migration remains unapplied and could not be checked with `psql`; live runtime was not tested. No database or deployment operation was performed.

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



