# Draft Policy Code Review

## Status and scope

Both policy routes display **“Draft - not yet approved”**. The supplied Terms and Privacy drafts are preserved byte-for-byte in `src/content/terms-of-service.md` and `src/content/privacy-policy.md`; bracketed text has not been filled in. This is a source-code comparison, not legal advice, a production configuration audit, or confirmation that external providers follow the draft.

The client and checked-in Supabase migrations/functions were reviewed. Runtime provider contracts, deployed database/storage configuration, hosting logs, backups, and actual production behavior are outside this repository review.

## Every unresolved placeholder

The source drafts contain 20 placeholder occurrences (9 in Terms, 11 in Privacy):

| Draft | Placeholder | Occurrences / location |
|---|---|---|
| Terms | `[Insert Date]` | 2: Effective Date and Last Updated |
| Terms | `[Insert Hyper Tutor Website URL]` | 1: policy header |
| Terms | `[Insert Legal Company or Business Name]` | 1: agreement/operator definition |
| Terms | `[Insert Applicable Jurisdiction]` | 1: governing law |
| Terms | `[Insert Legal Business Name]` | 1: contact details |
| Terms | `[Insert Official Support Email]` | 1: contact details |
| Terms | `[Insert Website URL]` | 1: contact details |
| Terms | `[Insert Registered Business Address]` | 1: contact details |
| Privacy | `[Insert Date]` | 2: Effective Date and Last Updated |
| Privacy | `[Insert Hyper Tutor Website URL]` | 1: policy header |
| Privacy | `[Insert Legal Company or Business Name]` | 1: data controller |
| Privacy | `[Insert Privacy Contact Email]` | 1: introductory contact |
| Privacy | `[Insert Website URL]` | 2: introduction and contact details |
| Privacy | `[Insert Legal Business Name]` | 1: contact details |
| Privacy | `[Insert Privacy Contact Name or Department]` | 1: contact details |
| Privacy | `[Insert Official Privacy Email]` | 1: contact details |
| Privacy | `[Insert Registered Business Address]` | 1: contact details |

These are deliberately distinct strings in the supplied drafts. Confirm the responsible legal entity, official web address, effective/revision dates, governing jurisdiction, support and privacy contact points, and registered address before approval. Do not treat the public routes or signup checkbox as approval or legal acceptance.

## Age minimum and age-related controls

Both drafts state a minimum age of **16**, subject to different minimum ages required by applicable law. They also describe parental/guardian involvement or authorization where law requires it and say the service will not knowingly collect information below the applicable age without that authorization.

**Code check: not implemented / not verifiable.** The signup UI and auth signup request collect a name, email, and password, but no date of birth or age declaration; no minimum-age validation, parent/guardian authorization flow, or age-related account restriction was found in the checked-in client, Supabase functions, or SQL migrations. The product behavior does not currently enforce these age statements.

## Privacy-policy data-practice claims checked against code

Status meanings: **Supported** means code visibly implements the described feature or data flow; **Partial** means only part is visible or the claim depends on external configuration; **Not evidenced** means the claim cannot be established from checked-in code. A feature being present does not prove its legal basis, security level, retention period, provider contract, or production configuration.

| Policy claim | Code comparison | Status |
|---|---|---|
| Account name/display name, username, email, profile, preferences, and account/authentication information are collected. | Signup submits email and name metadata to Supabase Auth; onboarding/settings load and update a Supabase `profiles` record. OAuth login is also offered. | **Supported**, except details such as account-creation-date processing are provided by the auth service and not defined by the client. |
| Readable passwords are not stored; passwords use secure authentication infrastructure. | The client passes the password to Supabase Auth and does not write it into profile tables. The deployed Supabase Auth storage/credential controls are not in this repository. | **Partial**; the client behavior is consistent, but password handling/security cannot be confirmed here. |
| Subjects, schedules, study activity/duration, notes, flashcards, uploaded resources, learning preferences, progress, achievements, XP, gems, and streaks are processed. | Profile settings, study sessions/history, materials, uploads, achievements and gamification are implemented in the app and migrations. | **Supported** as feature categories. |
| Questions/prompts, AI replies, study context, and feedback about AI content are processed. | Tutor requests send user messages and conversation context to Supabase Edge Functions; AI conversations/messages are stored; session materials and tutor state can be included; tutor feedback submission exists. | **Supported** for these flows. Exact backend retention/access is not established by the client alone. |
| IP, browser/device/OS, login/session, activity, errors, security/diagnostic data, and approximate location may be collected. | Supabase Auth sessions are used; browser timezone is stored in the profile; app and Edge Functions write some diagnostic/error records and client logs. No app geolocation collection or explicit client IP collection was found. Hosting/auth infrastructure may independently log IP/device data, but its settings are outside this code review. | **Partial**. IP/browser/OS and approximate-location statements require infrastructure confirmation; timezone is not equivalent to approximate location. |
| Uploaded documents/images/resources are processed and stored for learning features. | The Library and study materials upload files to Supabase Storage and keep resource metadata. File type/size restrictions are visible in the client and migrations. | **Supported** for uploads that the configured buckets accept. Bucket deployment and access settings still require verification. |
| Users should not upload sensitive information absent a need and safeguards. | This is advice, not a control. Upload features do not generally detect or block sensitive personal data. | **Not enforced by the app.** |
| Account management includes account creation, authentication, settings and support. | Signup/login/OAuth, profile settings, feedback/support-like forms, and auth flows exist. | **Supported**, with support routing/contact details still unresolved. |
| Personalized learning includes explanations, recommended activities/plans, practice questions and learning sessions. | AI tutor, generated study materials, session planning and learning recommendations are implemented. | **Supported** as product features; model quality and results are not guaranteed. |
| Progress tracking records study activity, learning progress, XP/achievements, streaks and statistics. | Study history, gamification and analytics UI read/write these records. | **Supported**. |
| Platform operations include database/resource management, diagnostics, performance and reliability. | The app uses Supabase database/storage and has client/server error logging. | **Partial**; actual monitoring, performance-improvement use and reliability operations are not provable from feature code. |
| Security/fraud processing detects unauthorized access, reward manipulation, suspicious activity, and enforces rules. | Auth checks, user-scoped RLS policies, tutor rate limits, validation and reward logic exist. | **Partial**. No comprehensive intrusion/fraud-monitoring or suspicious-activity program is evidenced; do not imply these are exhaustive or continuously monitored. |
| Communications include account notifications, service announcements, support replies and policy-change notices; optional marketing requires consent. | Auth confirmation/reset flows, in-app/push notifications and feedback/replies exist. No policy-change notification or marketing-consent workflow was found. | **Partial**; policy notices/marketing controls need confirmation or implementation. |
| Legal bases include contract, consent, legitimate interests, legal obligations, and other lawful grounds. | Legal bases are legal/process descriptions, not determined by UI or SQL. | **Not verifiable from code**; legal review required. |
| AI providers process prompts/context; generated output can be inaccurate; no unrelated advertising/profiling; no third-party-model training absent disclosure/consent; safeguards for significant automated decisions. | The checked-in tutor functions send prompts to Groq (`api.groq.com`) and use AI-generated replies. No ad/profiling or model-training code was found, but provider terms/configuration are not in the repository. No significant-decision workflow was found. | **Partial / not evidenced**. Groq processing is code-visible. The training, advertising, profiling, provider-retention, and automated-decision statements cannot be confirmed by this code. |
| Information is shared with hosting/database, authentication, AI, storage, and legal/regulatory providers as needed; data is not sold. | Supabase is used for auth/database/storage/functions and Groq for AI; Google OAuth/Calendar, push services, and Paystack integrations are also present. The code does not establish provider contracts, legal disclosures, or whether any data is sold outside the product code. | **Partial**. Privacy draft should name/describe actual relevant providers and flows after operational review. “We do not sell” is **not verifiable from code**. |
| Security controls include access controls, database policies, encryption in transit, secure storage, monitoring, reviews, backup/recovery. | Checked-in migrations define multiple user-scoped RLS policies and storage access policies; app requests use Supabase HTTPS endpoints. | **Partial**. RLS intent is visible, but deployed policies, encryption at rest, backups/recovery, monitoring, and regular security reviews are not established by this repository. |
| Personal information is kept only as long as needed; deletion/anonymization and backup expiry apply. | Users can delete some records/materials and clear AI conversation history. No general retention schedule, automated anonymization, backup expiry policy, or comprehensive account deletion workflow is present in the checked-in app. | **Not evidenced** for the policy-wide retention promises. |
| Users can access/correct/delete/restrict/object/export data, withdraw consent, and complain to a regulator. | Some profile data can be viewed/edited and individual content can be deleted. No general privacy request, export, restriction/objection, consent withdrawal, or regulator complaint workflow was found. | **Partial**; several listed rights do not have a dedicated app flow and depend on an external contact process, which is still a placeholder. |
| Cookies/similar technology maintains sessions/preferences, performance, usage, security; consent is collected for nonessential tracking. | The app uses browser `localStorage`/`sessionStorage` (including Supabase auth persistence and preferences). No cookie-preference/consent manager or explicit `document.cookie` usage was found. | **Partial**. The storage/session behavior is visible; cookie use by hosting/third parties and consent handling are not. |
| Minimum age 16 and child/parental safeguards. | No age gate, birthdate collection, or parental-consent workflow found. | **Not implemented / not evidenced**; see age section above. |
| Providers may transfer data internationally and appropriate safeguards will apply. | External providers and APIs are used, but the code does not configure or document processing regions or transfer safeguards. | **Not verifiable from code**. |
| Third-party links/services have independent privacy practices. | Google Calendar and external service integrations are present. | **Partial**; the independence and applicable terms depend on each service. |
| Breaches are investigated and users/regulators are notified when legally required. | Some application/AI errors are logged. No incident response or breach notification workflow was found. | **Not evidenced**; error logs are not a breach-response program. |
| Policy changes are communicated and renewed consent is obtained when required. | Signup has a required checkbox, but the consent value is only checked in the UI and is not included in the signup request or recorded as a consent event. No policy versioning/notice workflow was found. | **Not implemented / not evidenced.** The checkbox alone does not establish a stored consent record. |
| Privacy contacts and complaints are handled through the stated contact details. | The contact values remain placeholders; no code-based privacy-request/complaints intake process was identified. | **Not ready for publication.** |

## Additional code-visible data categories to reconcile before approval

The Privacy draft's categories should be compared against these additional features in the repository: community profiles/posts/messages/reports, feedback and support conversations, notification preferences and push-subscription/device tokens, profile images, Google Calendar event details and OAuth scopes, and billing/payment/subscription records when those features are used. Their presence does not automatically mean every item is personal information in every jurisdiction; the policy owner should confirm whether, when, and by whom each is processed.

## Terms claims needing product confirmation

- The Terms also state an age minimum of 16 and legal-age/guardian involvement. The same absent age gate/authorization flow means this is not enforced by the app.
- Section 10.1 says users may request account deletion through account settings or by contacting the operator. Settings has a “clear all AI chat history” action, but no general account-deletion flow was found. Deleting selected study materials or chats is not account deletion.
- Other service descriptions (AI tutoring, study planning/materials, analytics/gamification, community) have corresponding code features. Claims about uninterrupted availability, legal rights, intellectual-property ownership, liability, governing law, and dispute resolution are not verifiable from application code.

## Required follow-up before approval

1. Fill every placeholder with approved business, contact, date, jurisdiction, and web-address details.
2. Resolve and implement the age/guardian policy or revise the draft after legal/product approval.
3. Confirm actual AI, hosting, auth, storage, analytics/logging, push, calendar, email, and payment-provider data handling and contracts.
4. Approve precise retention, deletion, backup, access-request, breach-response, cookie/consent, and policy-change processes.
5. Reconcile all code-visible data categories and the account-deletion promise with real product behavior.
