# UI Updates and Layout Glitch Backlog

**Prepared:** 2026-12-23  
**Source:** Static repository audit and its follow-up fixes in [AUDIT_REPORT.md](./AUDIT_REPORT.md).  
**Important:** No browser/device screenshots or live deployment were inspected. Items marked **Verify** are suspected or unconfirmed visual problems, not confirmed defects. Capture screenshots and reproduce them before changing layout.

## Status key

- **Fix done:** Source code was updated; still test in a real browser.
- **Confirmed / needs work:** A source-level user-facing problem was found and remains.
- **Verify:** The audit could not confirm the behavior without browser/device testing.
- **Backend/legal dependency:** The UI depends on a server workflow or approved policy/content that is not available in this repository.

## Priority guide

- **P0:** Prevents a user from understanding an important action, blocks a critical flow, or creates a trust/accessibility risk.
- **P1:** Important workflow or responsive-layout issue.
- **P2:** Polish, consistency, or lower-risk improvements.

## Screen-by-screen UI backlog

### 1. Sign-in, sign-up, and onboarding

- **P0 — Terms and Privacy are unavailable** — **Confirmed / legal dependency.** Sign-in now states plainly that the documents are unavailable instead of opening fake alerts. Signup still asks for agreement without providing the documents; approved, readable, keyboard-accessible policy links are required before informed consent can be collected. Do not invent legal copy in the UI.
- **P1 — Signup form validation and labels** — **Fix done in source.** Signup now uses a semantic submit form, so Enter and native required/email validation work, and its visible labels are programmatically connected to the inputs. Verify with keyboard and screen reader.
- **P1 — Calendar consent is too broad during authentication** — **Fix done.** Normal Google sign-in/sign-up no longer requests Calendar event access. Verify that only the explicit Calendar connection flow asks for that permission and clearly explains why.
- **P1 — Login field labels** — **Fix done.** Email and password labels are programmatically connected to their fields. Verify with keyboard and screen reader.
- **P1 — Onboarding verification failure** — **Fix done.** A failed profile/onboarding check now has a visible message and retry action instead of silently appearing to be an incomplete profile. Verify the message is readable on a narrow screen and does not strand a signed-in user.
- **P2 — Small-screen form layout** — **Verify.** Check login/signup dialogs, error messages, password visibility controls, OAuth buttons, consent text, and the on-screen keyboard at 360px and 390px widths.

### 2. Dashboard and global navigation

- **P1 — Home active-state bug** — **Fix done in source.** Active navigation is derived from the current route. Confirm dashboard navigation highlights the correct item after route changes and browser back/forward.
- **P1 — Multiple tutor entry points may look duplicated** — **Verify.** The audit could not establish whether the orange/red tutor controls appear together at particular breakpoints. At each viewport, ensure there is one clear primary tutor action and that secondary entry points do not overlap content.
- **P1 — Floating controls and dashboard content may overlap** — **Verify.** Test the tutor button, create-session button, widgets, dashboard cards, and bottom navigation at phone, tablet, and desktop sizes. Keep controls clear of the timer, “Add” actions, dialogs, and device safe areas.
- **P1 — Tutor panel positioning** — **Verify.** Confirm the tutor button remains reachable and the open panel stays fixed while its message list scrolls. Check stacking order over dialogs, community rooms, and the mobile bottom navigation.
- **P1 — Oversized initial JavaScript entry** — **Fix done in source.** The authenticated shell and not-found route are lazy-loaded, and achievement icons use a bounded named-icon map instead of importing the entire icon library. The entry is 33.86 kB and the largest production chunk is 440.68 kB; confirm loading and navigation in a real browser.
- **P2 — Responsive navigation duplication** — **Likely intentional; verify.** Settings may appear in desktop sidebar and mobile bottom navigation as responsive alternatives. Ensure only the appropriate navigation is visible at each breakpoint and never show duplicate active controls simultaneously.
- **P2 — Loading and empty states** — **Verify.** Check that loading indicators and empty dashboard cards fit without shifting floating controls or causing horizontal scrolling.

### 3. Study environment and AI tutor

- **P1 — Break notification render crash** — **Fix done.** Imported the missing close icon. Trigger the break-notification state and confirm the dismiss button works.
- **P1 — Study tools identifier error** — **Previously fixed in source.** The audit found no `isToolsOpen` reference. Verify there is no stale deployed bundle and that every tool panel opens/closes correctly.
- **P1 — Timer/tool/action overlap** — **Verify.** On narrow screens, check the timer, tool selectors, “Add” actions, finish/reset buttons, break notification, and keyboard. Controls should wrap or stack instead of covering one another.
- **P1 — Tutor panel scroll and fixed controls** — **Verify.** Confirm the header/actions stay usable while the transcript scrolls, including with a long response and the mobile keyboard open.
- **P1 — Chat auto-scroll** — **Source fix present; browser behavior unverified.** Confirm new assistant/user messages scroll into view when the user is already at the bottom, but do not yank the viewport when the user scrolls up to read older messages.
- **P1 — Tutor loading transition** — **Fix done.** Tutor code is now lazy-loaded when opened. Check the loading state, first open, close/reopen, and slow-network behavior; the loading state should be announced and should not block the rest of the app.
- **P2 — Long content and math rendering** — **Verify.** Check Markdown, equations, code, long words/URLs, and wide tables at phone width. Content must wrap or scroll inside its own region without widening the page.

### 4. Planner and calendar

- **P1 — Planner schema/query failures** — **Backend dependency; UI error surface exists.** The client/schema mismatch remains unresolved. When a query fails, show the existing visible error and Retry action; never present the failed query as an empty calendar. A consistent backend schema is still required for the planner to work reliably.
- **P1 — Partial planner query failures looked like complete data** — **Fix done in source.** If any of the four planner data sources fails, the page now reports which sections could not load and clears stale activities rather than presenting a partial calendar as complete.
- **P1 — Calendar items missing from weekly/monthly views** — **Verify.** Compare sessions, deadlines, recurring items, group sessions, and time blocks across calendar views using staging data. Confirm timezone boundaries and that the selected date matches the displayed date.
- **P1 — Mobile day selector opened the add-activity dialog** — **Fix done in source.** Day tabs now select the date and update that day's agenda; adding an activity remains a separate action. The date input now formats dates in local time, and the displayed week range matches the calendar's Sunday-first grid.
- **P1 — Planner filter and focus controls were inert** — **Fix done in source.** The filter now narrows calendar items by activity type, and the unsupported Focus control was removed rather than presented as a working action.
- **P1 — Calendar “Add” and timer/widget overlap** — **Verify.** Test the add-session action, date controls, stats cards, calendar grid, and floating tutor controls at 360px, 390px, tablet, and desktop.
- **P1 — Past date/time validation** — **Source fix present.** The form rejects past activity start times. Test dates around midnight and timezone changes; confirm deadlines with different semantics are not incorrectly blocked.
- **P2 — 100-hour planner entry** — **Requirement unclear.** The activity form caps a single activity at 12 hours and weekly hours at 80. Confirm the intended meaning of the reported “100 hours” before changing either limit.
- **P2 — Dense calendar readability** — **Verify.** Ensure overlapping activities, long titles, recurring markers, and color labels remain distinguishable without clipping. Provide a list/day alternative on small screens if the grid cannot remain readable.

### 5. Progress and streak views

- **P1 — Clickable badge cards were not keyboard-operable** — **Fix done in source.** Interactive compact and full badge cards now expose button semantics, support Enter/Space activation, and show keyboard focus.
- **P1 — Study-history detail requests could remain stuck loading** — **Fix done in source.** Network/query exceptions now produce an error state with Retry, and clickable timeline notes support keyboard activation. Returning from a note opened in history goes back to that history entry.
- **P1 — History query failure looking like empty progress** — **Fix done.** History query errors now enter an explicit error state instead of silently omitting completed sessions. Verify error copy and recovery.
- **P1 — Streak value/icon mismatch** — **Verify.** Check loading, zero, active, frozen, missed, timezone-cutoff, and query-error states with representative staging accounts. Do not show “0d” while the value is still loading or unavailable.
- **P2 — New-user empty state** — **Verify.** Confirm a new account sees helpful empty-state guidance rather than fabricated progress or unexplained blank charts.
- **P2 — Chart fit and labels** — **Verify.** Check chart legends, axis labels, tooltips, and metric cards at phone widths, browser zoom, and dark mode. Prevent chart overflow and unreadable text.

### 6. Settings and billing

- **P1 — Mobile dark-mode behavior** — **Verify.** The source uses a shared theme state, but no mobile browser was tested. Toggle dark mode from Settings on a phone-sized viewport and verify the whole app updates immediately and persists after navigation/reload.
- **P1 — Unsupported downgrade action** — **UI fix done; workflow remains unavailable.** The button is disabled with an explanation instead of pretending a downgrade was submitted. A real cancellation/period-end flow needs a backend/business rule and should replace this state only when available.
- **P1 — Placeholder paid-plan prices were purchasable** — **Fix done in source.** Paid-plan checkout is now disabled while the UI identifies the prices as unconfirmed; enable it only after the actual prices are approved and reflected in the plan data.
- **P1 — Settings navigation duplicate** — **Verify.** Check desktop sidebar versus mobile bottom navigation and ensure the visible active item is correct.
- **P2 — Billing readability** — **Verify.** Check plan cards, renewal dates, payment history table, currency, and status badges on narrow screens. Tables should scroll within their container rather than expanding the whole page.
- **P2 — Save/error feedback** — **Verify.** Settings save failures and loading states should be visible, associated with the relevant controls, and recoverable without losing unsaved input.

### 7. Feedback, notifications, and PWA

- **P1 — Logout/dashboard feedback delivery** — **Fix done in source.** The dialog now calls the existing feedback submission service and shows success only after confirmed submission; errors remain visible. Test success, server error, rate limit, and retry with an authenticated staging account.
- **P1 — Offline app shell** — **Source fix done.** The missing logo path was corrected, cache name was incremented, and precache failures are logged. The eight listed assets exist in the production build. Cold offline launch and install still require a real browser/device test.
- **P1 — Install prompt and notification permission UI** — **Verify.** Check that prompts do not cover primary actions, respect dismissal, and behave safely when permission is denied or unavailable.
- **P2 — Notification click/deep link** — **Verify.** Confirm notification links open the intended screen, preserve the current app window when possible, and use a safe in-app fallback.
- **P2 — Mobile safe areas** — **Verify.** Check bottom sheets, fixed controls, and notification banners with device safe-area insets and the keyboard visible.

### 8. Community and study rooms

- **P1 — Friend picker keyboard access and failed-load feedback** — **Fix done in source.** Friend rows are now semantic, keyboard-operable buttons, and failed friend/chat requests show an error instead of silently appearing as an empty list or doing nothing; friend loading can be retried.
- **P1 — Room join failure** — **Verify.** The audit could not test a real room or production schema. Test valid, full, closed, and nonexistent rooms in staging. Show a distinct actionable message for each state rather than a generic “not found or closed.”
- **P1 — Dialog and chat layout** — **Verify.** Check room, group, forum, chat, and report dialogs for clipping, focus trapping/return, keyboard overlap, and scroll containment on phone and desktop.
- **P2 — Long usernames/content** — **Verify.** Ensure profiles, group cards, messages, and forum posts wrap safely and do not push action buttons off-screen.
- **P2 — Moderation/report confirmation** — **Verify.** Make clear when a report was submitted, what happens next, and where errors can be retried. Do not claim a report has been handled when only submitted.

## Cross-screen responsive and accessibility pass

Test every critical flow at **360px, 390px, tablet, and desktop** widths, plus browser zoom and mobile keyboard:

- No horizontal page scrolling; tables or wide content scroll only inside their own region.
- Fixed tutor controls, bottom navigation, dialogs, and banners do not cover important content or one another.
- Buttons meet touch-size expectations, have visible focus, and remain reachable by keyboard.
- Inputs have programmatic labels; dialogs announce titles, errors, loading, and completion states.
- Focus enters and returns from dialogs correctly; Escape/back behavior is consistent.
- Light/dark themes preserve readable contrast; status is not communicated by color alone.
- Reduced-motion preferences are respected; loading animations have useful text alternatives.
- Test browser back/forward, direct route loads, reloads, and signed-in/signed-out redirects.

## Known source fixes to re-check in a browser

- Dashboard navigation active state.
- Study-chat auto-scroll behavior.
- `isToolsOpen` stale-source report.
- Study-break notification close action.
- Feedback submission success/error behavior.
- Progress history error state.
- Service-worker install and offline fallback.
- Lazy-loaded routes and tutor loading state.

## Out of scope for UI-only changes

This backlog records presentation and interaction requirements. It does not resolve server-side planner schema divergence, rewards/streak/friendship integrity, AI endpoint deployment/rate limits, webhook semantics, account deletion/export, or legal policy. UI must show truthful errors and unavailable states until those services are implemented and verified.
