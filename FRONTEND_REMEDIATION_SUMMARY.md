# Frontend Remediation Summary

- Fixed the missing close icon that could crash the study-break notification.
- Updated the AI tutor client to call the checked-in tutor functions with their expected request formats.
- Added tests for AI tutor request formats and invalid session IDs.
- Connected the logout feedback dialog to the existing feedback submission service.
- Disabled the unfinished subscription downgrade control and explained that it is unavailable.
- Fixed the service worker's missing logo precache path and made cache failures visible.
- Fixed the Node test import path for realtime code.
- Fixed lint errors and React hook dependency warnings.
- Made onboarding lookup failures visible and added a retry action.
- Made Progress report history-query failures instead of showing incomplete results.
- Connected login labels to their form fields.
- Made sign-up use native form submission and browser validation, connected all visible fields to their labels, and replaced fake legal-document alerts with an honest availability notice.
- Fixed the Planner mobile day selector, local-date input display, and week-range mismatch; made the activity filter work and removed the inactive Focus control.
- Disabled paid-plan checkout while the displayed prices are explicitly marked unconfirmed.
- Made Friend Picker rows keyboard-accessible and added visible retry/error states for friend loading and chat creation.
- Made clickable achievement cards keyboard-operable with button semantics and visible focus.
- Made Planner show failures from any required data source instead of presenting a partial calendar as complete.
- Added retryable error handling to study-history details and fixed keyboard navigation and return navigation for timeline notes.
- Removed Calendar permissions from normal Google sign-in and sign-up.
- Lazy-loaded routes, the authenticated app shell, the not-found page, and AI chat; replaced dynamic all-icon loading with a bounded icon map.
- Reduced the initial JavaScript entry from 795.83 kB to 33.86 kB; no production chunk now exceeds Vite's 500 kB warning threshold.
- Updated vulnerable compatible dependencies and both lockfiles.
- Updated the audit report with completed work and remaining limitations.
- Confirmed lint passes, all 347 tests pass, the production build succeeds, service-worker precache assets exist, and dependency audits report no known vulnerabilities.

## Still outstanding

- Approved Terms and Privacy documents, age/guardian policy, and account export/deletion.
- Backend issues, including planner schema alignment and server-side data integrity.
- A working subscription downgrade workflow.
- Confirmed paid-plan pricing before checkout can be safely enabled.
- Browser/device testing for responsive layout, accessibility, offline launch, and live service behavior.
- Browser/device testing is still needed for responsive layout, accessibility, offline launch, and live service behavior.
