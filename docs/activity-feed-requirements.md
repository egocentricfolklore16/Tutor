# Activity Feed: Data and Live Updates

This document describes what must be in place for the Community activity feed
to show real community activity and update while a user is viewing it.

## How the feed works today

1. The Community page renders `ActivityFeed` for the signed-in user.
2. `useActivityFeed` requests the newest rows from `activity_events`, loads
   actor profiles and cheers, then renders each event.
3. New events in Realtime trigger a debounced feed reload. Reconnect, network
   recovery, and returning to the tab also trigger a reload.
4. The database migration creates an event when a row is inserted into
   `study_history`.

Relevant implementation:

- `src/features/community/components/feed/ActivityFeed.jsx`
- `src/features/community/hooks/useActivityFeed.js`
- `src/features/community/services/feedService.js`
- `src/features/community/components/feed/ActivityItem.jsx`
- `supabase/migrations/20250526000000_activity_feed_and_community.sql`
- `supabase/migrations/20250528000000_activity_cheers.sql`

The visible feed is therefore only as active as the event producers: no
`activity_events` row means there is nothing to show.

## Requirements for feed items to appear

### 1. The database schema and migrations must be deployed

The database needs:

- `public.activity_events`, with an `actor_id`, supported `type`, JSON `payload`,
  `visibility`, optional `group_id`, and `created_at`.
- `public.activity_cheers` for persistent cheers.
- The `study_history` insert trigger that emits `session_completed` events.
- The indexes and row-level security policies from the activity feed migrations.
- The referenced community data (`friendships`, `study_groups`,
  `study_group_members`, and `community_profiles`) with the columns used by the
  policies and client queries.

Apply the migrations in order and verify they succeeded in the target Supabase
project. The client cannot display feed data if its schema is missing, even if
the frontend code is deployed.

### 2. A supported event must be written for each activity

The database currently allows these event types:

| Type | Payload used by the feed | Current producer seen in code |
| --- | --- | --- |
| `session_completed` | `duration_minutes`, `xp_earned`, `subject` | `study_history` insert trigger |
| `streak_milestone` | `days` | No automatic producer found |
| `level_up` | `level` | No automatic producer found |
| `group_joined` | `group_name` | No automatic producer found |
| `achievement_unlocked` | `title` | No automatic producer found |

Use the existing `publishActivityEvent(actorId, type, payload, visibility,
groupId)` service for client-published events, or add a server/database
producer where that is more reliable. The event type must satisfy the database
constraint. Keep payload keys aligned with the display logic in
`ActivityItem.jsx`; optional keys have fallback text, but useful payloads make
events accurate.

For session events, verify that the application actually inserts valid
`study_history` rows. The trigger uses defaults for missing duration, XP, and
subject, and intentionally prevents feed-event failures from breaking the
study-history insert.

### 3. Actor profiles must be available

The feed looks up each event's `actor_id` in `community_profiles` and uses the
username, name, image, and level for the avatar and author line. Ensure these
profiles exist and are readable by authenticated feed viewers. If a profile
cannot be found, the UI falls back to a generic “Learner” profile.

### 4. Visibility and relationships must permit the viewer to read the event

The `activity_events` row-level security policy allows a viewer to read:

- Their own events.
- `public` events.
- `friends` events from accepted friends.
- `group` events for groups where the viewer is a member.

Events need the intended visibility and, for group events, the correct
`group_id`. Friend feeds require accepted friendship records; group feeds
require correct group membership records. Test with separate accounts: an
event being present in the database does not guarantee every viewer is allowed
to see it.

The feed query relies on Supabase row-level security to scope which events the
viewer can access. The UI filters further by event type for milestones and by
visibility for friends and groups.

## Requirements for live updates

Live display means: when an allowed event is inserted, a viewer already on the
feed receives a Realtime notification and reloads the newest feed page. It
doesn't mean every app action automatically creates an event.

1. Enable Supabase Realtime/Postgres Changes for `public.activity_events`.
   Include `public.activity_cheers` if cheer counts should update live too.
   The Realtime publication is separate from creating the tables; confirm the
   tables are in the project's `supabase_realtime` publication.
2. Subscribe to the actual table names. `useActivityFeed` currently subscribes
   to `activity_events` and `activity_cheers`, but also subscribes to
   `activity_feed` and `activity_feed_reactions`. Those latter names are not
   created by the activity-feed migrations and should only be retained if those
   tables are intentionally present in the deployed schema.
3. Keep the subscription authenticated and ensure the viewer's select policy
   allows the relevant event. Realtime cannot make a row visible when RLS
   denies it.
4. Verify the channel reaches `SUBSCRIBED` and inserted rows cause the
   debounced reload. The shared realtime helper retries failed channels and
   reloads on reconnect/recovery, but publication or policy misconfiguration
   still needs to be corrected.
5. Test across two accounts: have one account perform an action that emits an
   event, and confirm the other eligible account sees it without manually
   refreshing. Repeat for non-friends, friends, and group members to confirm
   privacy boundaries.

The client currently refreshes the feed after an event notification and polls
for recovery only while the Realtime connection is unhealthy. This is a
refresh-based live feed, not a continuously appended event stream.

## Cheers and interactions

Cheers require `activity_cheers`, its RLS policies, and a valid signed-in user.
The client aggregates cheers for the visible event page and stores whether the
current user has cheered. The uniqueness constraint allows one cheer per user
per event. Verify insert/delete permissions and the visible count when testing.

## Practical readiness checklist

- [ ] Feed migrations have been applied successfully in the target project.
- [ ] Authenticated users can read their own and policy-authorized
      `activity_events`.
- [ ] Completing a study session creates a `study_history` row and then a
      `session_completed` event.
- [ ] Each desired milestone/group action has an event producer and writes a
      supported type with a useful payload.
- [ ] Event visibility and optional `group_id` match the intended audience.
- [ ] Actor rows exist in `community_profiles` and can be read by viewers.
- [ ] `activity_events` is enabled in the Supabase Realtime publication.
- [ ] The feed subscribes to real deployed table names and its channel reaches
      `SUBSCRIBED`.
- [ ] A newly inserted event appears on an open eligible viewer's feed without
      a manual refresh.
- [ ] Friend, group, and public visibility behavior is verified with distinct
      accounts.
- [ ] Cheer counts and the current user's cheer state work if cheers are
      enabled.
- [ ] Empty, loading, and error states have been checked; an empty feed is
      expected when no eligible event rows exist.

## Troubleshooting order

If the feed is empty or not live, check in this order:

1. Is the correct authenticated user looking at the Community feed?
2. Does `activity_events` contain a recent row for the action?
3. Did the automatic trigger run, or is the app action missing an event
   producer?
4. Does the event pass the viewer's RLS policy and selected filter?
5. Can the viewer query the actor's `community_profiles` row?
6. Is `activity_events` in the Realtime publication, and is the client
   subscribed to that actual table?
7. Does the Realtime channel show `SUBSCRIBED` and does its insert notification
   trigger a feed reload?
