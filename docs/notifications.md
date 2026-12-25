# Notifications

## How it works

```
Something happens (message, friend request, planner reminder due, ...)
  -> database trigger, or queue_scheduled_notifications() every minute
  -> row in in_app_notifications (the inbox, updated live in the app)
  -> send-push edge function (only if the person has a registered device)
  -> phone or desktop alert -> tap opens payload.url
```

Everything is created in the database by `supabase/migrations/20261225130000_notifications_and_community.sql`.
Clients can only read, delete and mark their own rows as read. A failed notification never blocks the
action that caused it.

## What people receive

| Area | Types |
| --- | --- |
| Chat | `message` (one unread row per chat, with a count) |
| Friends | `friend_request`, `friend_request_accepted` |
| Groups | `group_join_request`, `group_join_approved`, `group_join_declined`, `group_invite`, `group_invite_accepted`, `group_member_joined`, `group_member_removed`, `group_role_changed`, `group_deleted` |
| Group sessions | `group_study_session_scheduled`, `group_session_updated`, `group_session_cancelled`, `group_session_live`, `group_session_reminder` |
| Help forum | `forum_answer`, `forum_answer_accepted`, `forum_upvotes` (at 1, 5, 10, 25, ... votes) |
| Tutoring | `match_request`, `match_accepted`, `match_declined`, `match_completed` |
| Feed | `activity_cheer`, `activity_comment` |
| Study reminders | `planner_reminder`, `flashcards_due`, `weekly_summary`, `session_reminder`, `streak_at_risk`, `streak_final`, `inactivity` |
| Progress | `achievement_unlocked`, `level_up`, `streak_milestone`, `streak_freeze_used` |
| Account | `payment_success`, `subscription_ending` |

`session_reminder`, `streak_at_risk`, `streak_final` and `inactivity` are pushed by the older
`send-notifications` function; the migration copies them into the inbox.

## Preferences

Stored in `notification_preferences` and edited in Settings > Notifications. `push_*` settings only stop
device alerts. Reminder settings stop the reminder itself. Quiet hours use the person's own timezone;
planner and group session reminders ignore them. The rules are in `supabase/functions/_shared/push-rules.js`.

## Set up

1. Run the migration.
2. Set the edge function secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` and `CRON_SECRET`,
   and `VITE_VAPID_PUBLIC_KEY` in the frontend. `npx web-push generate-vapid-keys` creates a key pair.
   `CRON_SECRET` must equal the `cron_secret` stored in Supabase Vault.
3. Deploy the functions. `send-push` checks its caller itself, so it needs `--no-verify-jwt`:

   ```bash
   supabase functions deploy send-push --no-verify-jwt
   supabase functions deploy planner-reminders --no-verify-jwt
   ```

`pg_cron` and `pg_net` must be enabled. Without `pg_cron`, call `planner-reminders` every minute instead.

## Adding a type

1. Add its wording and link to `notification_content()` in a new migration.
2. Call `create_notification()` from a trigger. Pass a `p_dedupe_key` if the event can fire twice.
3. Map it to a preference in `push-rules.js` if its prefix is not already covered.
