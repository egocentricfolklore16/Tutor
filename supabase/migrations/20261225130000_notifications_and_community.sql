-- Notifications and community upgrade.
-- Safe to re-run. Works with both in_app_notifications shapes seen so far (payload/is_read and
-- data/read_at) and skips features whose tables do not exist.

BEGIN;

DO $$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(t, ', ') INTO v_missing
  FROM unnest(ARRAY['profiles', 'in_app_notifications', 'notification_preferences', 'push_subscriptions',
    'conversations', 'conversation_participants', 'messages', 'friendships', 'activity_events', 'study_groups',
    'study_group_members', 'study_group_join_requests', 'study_group_bans', 'group_study_sessions',
    'group_study_session_participants']) t
  WHERE to_regclass('public.' || t) IS NULL;
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Apply the earlier migrations first. Missing tables: %', v_missing;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.conversation_mutes (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  muted_until timestamptz,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, conversation_id)
);
ALTER TABLE public.conversation_mutes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage their conversation mutes" ON public.conversation_mutes;
CREATE POLICY "Users manage their conversation mutes" ON public.conversation_mutes
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-------------------------------------------------------------------------------
-- 1. Notification storage
-------------------------------------------------------------------------------
ALTER TABLE public.in_app_notifications
  ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS body text,
  ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS delivery_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS pushed_at timestamptz,
  ADD COLUMN IF NOT EXISTS dedupe_key text;

DO $$
DECLARE
  v_constraint text;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'in_app_notifications' AND column_name = 'read_at') THEN
    EXECUTE 'UPDATE public.in_app_notifications SET is_read = true WHERE read_at IS NOT NULL AND NOT is_read';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'in_app_notifications' AND column_name = 'data') THEN
    EXECUTE $q$UPDATE public.in_app_notifications SET payload = data WHERE payload = '{}'::jsonb AND data IS NOT NULL$q$;
  END IF;

  -- The old CHECK on "type" rejected most notification types, which made reminders fail silently.
  FOR v_constraint IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.in_app_notifications'::regclass AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE public.in_app_notifications DROP CONSTRAINT %I', v_constraint);
  END LOOP;
END;
$$;

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT in_app_notifications_delivery_status_check
  CHECK (delivery_status IN ('pending', 'sending', 'sent', 'failed', 'skipped'));

CREATE UNIQUE INDEX IF NOT EXISTS in_app_notifications_dedupe_idx
  ON public.in_app_notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS in_app_notifications_user_created_idx
  ON public.in_app_notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS in_app_notifications_user_is_unread_idx
  ON public.in_app_notifications (user_id) WHERE NOT is_read;

ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view their in_app_notifications" ON public.in_app_notifications;
CREATE POLICY "Users view their in_app_notifications" ON public.in_app_notifications
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users update their in_app_notifications" ON public.in_app_notifications;
CREATE POLICY "Users update their in_app_notifications" ON public.in_app_notifications
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users delete their in_app_notifications" ON public.in_app_notifications;
CREATE POLICY "Users delete their in_app_notifications" ON public.in_app_notifications
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Clients can only read, delete and mark as read. The database writes everything else.
REVOKE INSERT, UPDATE ON public.in_app_notifications FROM anon, authenticated;
GRANT SELECT, DELETE ON public.in_app_notifications TO authenticated;
GRANT UPDATE (is_read) ON public.in_app_notifications TO authenticated;

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS push_messages boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_friend_requests boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_friend_accepts boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_groups boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_forum boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_tutoring boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_activity boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_milestones boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_message_preview boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS planner_reminders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS flashcard_reminders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS weekly_summary boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS group_reminders_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS group_reminder_30m boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS group_reminder_15m boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS group_reminder_0m boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS quiet_hours_start text,
  ADD COLUMN IF NOT EXISTS quiet_hours_end text;

-------------------------------------------------------------------------------
-- 2. Creating notifications
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.display_name(p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(
    (SELECT COALESCE(NULLIF(trim(full_name), ''), NULLIF(trim(username), '')) FROM public.profiles WHERE user_id = p_user_id),
    'Someone'
  );
$$;

-- One place for the wording and link of every notification type.
CREATE OR REPLACE FUNCTION public.notification_content(p_type text, p_actor text, p jsonb)
RETURNS TABLE (title text, body text, url text)
LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_group text := COALESCE(p->>'group_name', 'your study group');
  v_group_url text := '/community/groups' || COALESCE('?groupId=' || (p->>'group_id'), '');
  v_sessions_url text := v_group_url || CASE WHEN p ? 'group_id' THEN '&tab=sessions' ELSE '' END;
  v_post_url text := COALESCE('/community/help/' || (p->>'post_id'), '/community/help');
  v_question text := COALESCE('"' || (p->>'title') || '"', 'your question');
  v_subject text := COALESCE(p->>'subject', 'your subject');
BEGIN
  RETURN QUERY SELECT c.t, c.b, c.u FROM (VALUES
    ('message', p_actor, 'Sent you a message', COALESCE('/community/chat/' || (p->>'conversation_id'), '/community/chat')),
    ('friend_request', 'New friend request', p_actor || ' wants to be friends', '/community/friends'),
    ('friend_request_accepted', 'Friend request accepted', p_actor || ' accepted your friend request', '/community/friends'),
    ('group_join_request', 'New join request', p_actor || ' wants to join ' || v_group, v_group_url || CASE WHEN p ? 'group_id' THEN '&tab=requests' ELSE '' END),
    ('group_join_approved', 'You''re in!', 'Your request to join ' || v_group || ' was approved', v_group_url),
    ('group_join_declined', 'Join request declined', 'Your request to join ' || v_group || ' was declined', '/community/groups'),
    ('group_invite', 'Study group invitation', p_actor || ' invited you to join ' || v_group, '/community/groups'),
    ('group_invite_accepted', 'Invitation accepted', p_actor || ' joined ' || v_group, v_group_url),
    ('group_member_joined', 'New group member', p_actor || ' joined ' || v_group, v_group_url || CASE WHEN p ? 'group_id' THEN '&tab=members' ELSE '' END),
    ('group_member_removed', 'Removed from a group', 'You are no longer a member of ' || v_group, '/community/groups'),
    ('group_role_changed', 'Your group role changed', 'You are now ' || CASE p->>'role' WHEN 'owner' THEN 'the owner' WHEN 'admin' THEN 'an admin' ELSE 'a member' END || ' of ' || v_group, v_group_url),
    ('group_deleted', 'Study group closed', v_group || ' was deleted by its owner', '/community/groups'),
    ('group_study_session_scheduled', 'New group session', p_actor || ' scheduled "' || COALESCE(p->>'title', 'a study session') || '" in ' || v_group, v_sessions_url),
    ('group_session_updated', 'Group session changed', '"' || COALESCE(p->>'title', 'A study session') || '" in ' || v_group || ' has a new time', v_sessions_url),
    ('group_session_cancelled', 'Group session cancelled', '"' || COALESCE(p->>'title', 'A study session') || '" in ' || v_group || ' was cancelled', v_sessions_url),
    ('group_session_live', 'Group session is live', '"' || COALESCE(p->>'title', 'A study session') || '" in ' || v_group || ' has started', v_sessions_url),
    ('forum_answer', 'New answer', p_actor || ' answered ' || v_question, v_post_url),
    ('forum_answer_accepted', 'Your answer was accepted', p_actor || ' accepted your answer to ' || v_question, v_post_url),
    ('forum_upvotes', 'People find you helpful', 'Your ' || COALESCE(p->>'target', 'post') || ' on ' || v_question || ' reached ' || COALESCE(p->>'count', '1') || CASE WHEN p->>'count' = '1' THEN ' vote' ELSE ' votes' END, v_post_url),
    ('match_request', 'New tutoring request', p_actor || ' would like help with ' || v_subject || COALESCE(' (' || (p->>'topic') || ')', ''), '/community/tutors'),
    ('match_accepted', 'Tutoring request accepted', p_actor || ' accepted your request for ' || v_subject, COALESCE('/community/chat/' || (p->>'conversation_id'), '/community/tutors')),
    ('match_declined', 'Tutoring request declined', p_actor || ' can''t help with ' || v_subject || ' right now', '/community/tutors'),
    ('match_completed', 'Tutoring session completed', p_actor || ' completed your ' || v_subject || ' session' || COALESCE(' and rated it ' || (p->>'rating') || '/5', ''), '/community/tutors'),
    ('activity_cheer', 'You got a cheer', p_actor || ' cheered your activity', '/community/feed'),
    ('activity_comment', 'New comment', p_actor || CASE WHEN p->>'own_activity' = 'false' THEN ' also commented' ELSE ' commented on your activity' END || COALESCE(': ' || (p->>'preview'), ''), '/community/feed'),
    ('achievement_unlocked', 'Achievement unlocked', COALESCE(p->>'title', 'New badge') || COALESCE(' (+' || (p->>'xp_reward') || ' XP)', ''), '/achievements'),
    ('streak_milestone', COALESCE(p->>'days', '') || '-day streak!', 'You''ve studied ' || COALESCE(p->>'days', 'several') || ' days in a row. Keep going!', '/Progress'),
    ('streak_freeze_used', 'Streak saved', 'A streak freeze protected your streak. Study today to keep it going.', '/Dashboard'),
    ('level_up', 'Level ' || COALESCE(p->>'level', 'up') || ' reached', 'You reached level ' || COALESCE(p->>'level', 'up') || '. Nice work!', '/Progress'),
    ('payment_success', 'Payment received', 'Thanks! Your payment was successful.', '/Settings'),
    ('subscription_ending', 'Your plan ends soon', 'Your ' || COALESCE(p->>'plan', 'paid') || ' plan ends on ' || COALESCE(p->>'ends_on', 'soon') || '. Renew to keep your features.', '/Settings')
  ) AS c(k, t, b, u)
  WHERE c.k = p_type;
END;
$$;

-- Every insert passes through here, including inserts made by older database functions.
CREATE OR REPLACE FUNCTION public.prepare_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_content record;
BEGIN
  NEW.payload := COALESCE(NEW.payload, '{}'::jsonb);
  NEW.created_at := COALESCE(NEW.created_at, now());
  NEW.type := CASE NEW.type
    WHEN 'friend_accepted' THEN 'friend_request_accepted'
    WHEN 'group_request_accepted' THEN 'group_join_approved'
    WHEN 'group_request_declined' THEN 'group_join_declined'
    ELSE NEW.type
  END;

  IF NEW.actor_id = NEW.user_id THEN
    RETURN NULL;
  END IF;

  IF NEW.dedupe_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.in_app_notifications n
    WHERE n.user_id = NEW.user_id AND n.dedupe_key = NEW.dedupe_key
  ) THEN
    RETURN NULL;
  END IF;

  -- An older function and a trigger below can both report the same event in one transaction.
  -- now() is constant within a transaction, so an equal timestamp identifies the pair.
  IF NEW.actor_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.in_app_notifications n
    WHERE n.user_id = NEW.user_id AND n.type = NEW.type AND n.actor_id = NEW.actor_id
      AND n.created_at = now()
      AND (NEW.dedupe_key IS NULL OR n.dedupe_key IS NULL)
  ) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_content
  FROM public.notification_content(NEW.type, public.display_name(NEW.actor_id), NEW.payload);
  IF FOUND THEN
    NEW.title := COALESCE(NEW.title, v_content.title);
    NEW.body := COALESCE(NEW.body, v_content.body);
    IF NOT NEW.payload ? 'url' THEN
      NEW.payload := NEW.payload || jsonb_build_object('url', v_content.url);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_prepare_notification ON public.in_app_notifications;
CREATE TRIGGER tr_prepare_notification
  BEFORE INSERT ON public.in_app_notifications
  FOR EACH ROW EXECUTE FUNCTION public.prepare_notification();

CREATE OR REPLACE FUNCTION public.create_notification(
  p_user_id uuid,
  p_type text,
  p_actor_id uuid DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb,
  p_dedupe_key text DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_body text DEFAULT NULL,
  p_conversation_id uuid DEFAULT NULL,
  p_delivery_status text DEFAULT 'pending'
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;
  INSERT INTO public.in_app_notifications
    (user_id, type, actor_id, payload, dedupe_key, title, body, conversation_id, delivery_status)
  VALUES
    (p_user_id, p_type, p_actor_id, jsonb_strip_nulls(COALESCE(p_payload, '{}'::jsonb)), p_dedupe_key,
     p_title, p_body, p_conversation_id, p_delivery_status)
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.display_name(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notification_content(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_notification(uuid, text, uuid, jsonb, text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;

-- Push delivery. send-push applies preferences, quiet hours and mutes.
CREATE OR REPLACE FUNCTION public.deliver_notification_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE user_id = NEW.user_id) THEN
    UPDATE public.in_app_notifications SET delivery_status = 'skipped' WHERE id = NEW.id;
    RETURN NEW;
  END IF;
  PERFORM net.http_post(
    url := 'https://dktyutcxgijasiahvhni.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', COALESCE((SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret' LIMIT 1), '')
    ),
    body := jsonb_build_object('notificationId', NEW.id)
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Push delivery could not be queued: %', SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_deliver_notification_push ON public.in_app_notifications;
CREATE TRIGGER tr_deliver_notification_push
  AFTER INSERT ON public.in_app_notifications
  FOR EACH ROW WHEN (NEW.delivery_status = 'pending')
  EXECUTE FUNCTION public.deliver_notification_push();

-------------------------------------------------------------------------------
-- 3. Activity feed: posts, comments and trustworthy events
-------------------------------------------------------------------------------
ALTER TABLE public.activity_events
  ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES public.study_groups(id) ON DELETE CASCADE;

DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.activity_events'::regclass AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE public.activity_events DROP CONSTRAINT %I', v_constraint);
  END LOOP;

  -- Some deployments call the author user_id. Keep both columns in step so old and new code work.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'activity_events' AND column_name = 'user_id') THEN
    EXECUTE 'UPDATE public.activity_events SET actor_id = user_id WHERE actor_id IS NULL';
    EXECUTE $f$
      CREATE OR REPLACE FUNCTION public.sync_activity_actor() RETURNS trigger
      LANGUAGE plpgsql SET search_path = public, pg_temp AS $b$
      BEGIN
        NEW.actor_id := COALESCE(NEW.actor_id, NEW.user_id);
        NEW.user_id := NEW.actor_id;
        RETURN NEW;
      END;
      $b$
    $f$;
    EXECUTE 'DROP TRIGGER IF EXISTS tr_sync_activity_actor ON public.activity_events';
    EXECUTE 'CREATE TRIGGER tr_sync_activity_actor BEFORE INSERT ON public.activity_events FOR EACH ROW EXECUTE FUNCTION public.sync_activity_actor()';
  END IF;
END;
$$;

ALTER TABLE public.activity_events
  ADD CONSTRAINT activity_events_type_check CHECK (type IN ('session_completed', 'streak_milestone', 'level_up', 'group_joined', 'achievement_unlocked', 'post')) NOT VALID,
  ADD CONSTRAINT activity_events_visibility_check CHECK (visibility IN ('public', 'friends', 'group')) NOT VALID,
  ADD CONSTRAINT activity_events_post_text_check CHECK (type <> 'post' OR char_length(trim(COALESCE(payload->>'text', ''))) BETWEEN 1 AND 500) NOT VALID;

CREATE INDEX IF NOT EXISTS idx_activity_events_actor_created ON public.activity_events (actor_id, created_at DESC);

ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view accessible activity events" ON public.activity_events;
CREATE POLICY "Users can view accessible activity events" ON public.activity_events
  FOR SELECT TO authenticated
  USING (
    actor_id = (SELECT auth.uid())
    OR visibility = 'public'
    OR (visibility = 'friends' AND EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE f.status = 'accepted'
        AND ((f.requester_id = (SELECT auth.uid()) AND f.addressee_id = activity_events.actor_id)
          OR (f.addressee_id = (SELECT auth.uid()) AND f.requester_id = activity_events.actor_id))
    ))
    OR (visibility = 'group' AND group_id IS NOT NULL AND public.is_group_member(group_id, (SELECT auth.uid())))
  );

-- People write posts. Milestones only come from the database, so they can't be faked.
DROP POLICY IF EXISTS "Users can insert own activity events" ON public.activity_events;
DROP POLICY IF EXISTS "Users can write posts" ON public.activity_events;
CREATE POLICY "Users can write posts" ON public.activity_events
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = (SELECT auth.uid())
    AND type = 'post'
    AND ((visibility = 'group' AND group_id IS NOT NULL AND public.is_group_member(group_id, (SELECT auth.uid())))
      OR (visibility IN ('public', 'friends') AND group_id IS NULL))
  );
DROP POLICY IF EXISTS "Users can delete own activity events" ON public.activity_events;
CREATE POLICY "Users can delete own activity events" ON public.activity_events
  FOR DELETE TO authenticated USING (actor_id = (SELECT auth.uid()));
GRANT SELECT, INSERT, DELETE ON public.activity_events TO authenticated;

CREATE TABLE IF NOT EXISTS public.activity_cheers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id uuid NOT NULL REFERENCES public.activity_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unique_activity_user_cheer UNIQUE (activity_id, user_id)
);
ALTER TABLE public.activity_cheers ENABLE ROW LEVEL SECURITY;
-- The subqueries below run under the caller's own activity_events policy.
DROP POLICY IF EXISTS "Users can view activity cheers" ON public.activity_cheers;
CREATE POLICY "Users can view activity cheers" ON public.activity_cheers
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.activity_events e WHERE e.id = activity_id));
DROP POLICY IF EXISTS "Users can insert own activity cheers" ON public.activity_cheers;
CREATE POLICY "Users can insert own activity cheers" ON public.activity_cheers
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.activity_events e WHERE e.id = activity_id));
DROP POLICY IF EXISTS "Users can delete own activity cheers" ON public.activity_cheers;
CREATE POLICY "Users can delete own activity cheers" ON public.activity_cheers
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
GRANT SELECT, INSERT, DELETE ON public.activity_cheers TO authenticated;

CREATE TABLE IF NOT EXISTS public.activity_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id uuid NOT NULL REFERENCES public.activity_events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_activity_comments_activity ON public.activity_comments (activity_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_comments_user ON public.activity_comments (user_id, created_at DESC);
ALTER TABLE public.activity_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users view comments on visible activity" ON public.activity_comments;
CREATE POLICY "Users view comments on visible activity" ON public.activity_comments
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.activity_events e WHERE e.id = activity_id));
DROP POLICY IF EXISTS "Users comment on visible activity" ON public.activity_comments;
CREATE POLICY "Users comment on visible activity" ON public.activity_comments
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.activity_events e WHERE e.id = activity_id));
DROP POLICY IF EXISTS "Authors remove comments" ON public.activity_comments;
CREATE POLICY "Authors remove comments" ON public.activity_comments
  FOR DELETE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (SELECT 1 FROM public.activity_events e WHERE e.id = activity_id AND e.actor_id = (SELECT auth.uid()))
  );
REVOKE ALL ON public.activity_comments FROM anon;
GRANT SELECT, INSERT, DELETE ON public.activity_comments TO authenticated;

-- created_at is set here so the limit can't be avoided by backdating rows.
CREATE OR REPLACE FUNCTION public.limit_community_writes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_recent integer;
BEGIN
  NEW.created_at := now();
  IF TG_TABLE_NAME = 'activity_events' THEN
    IF NEW.type <> 'post' THEN RETURN NEW; END IF;
    SELECT count(*) INTO v_recent FROM public.activity_events
    WHERE actor_id = NEW.actor_id AND type = 'post' AND created_at > now() - interval '10 minutes';
  ELSE
    SELECT count(*) INTO v_recent FROM public.activity_comments
    WHERE user_id = NEW.user_id AND created_at > now() - interval '10 minutes';
  END IF;
  IF v_recent >= (CASE TG_TABLE_NAME WHEN 'activity_events' THEN 5 ELSE 20 END) THEN
    RAISE EXCEPTION 'You are posting too fast. Please wait a few minutes.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
-- "tr_z" runs after tr_sync_activity_actor: triggers fire in name order.
DROP TRIGGER IF EXISTS tr_z_limit_posts ON public.activity_events;
CREATE TRIGGER tr_z_limit_posts BEFORE INSERT ON public.activity_events
  FOR EACH ROW EXECUTE FUNCTION public.limit_community_writes();
DROP TRIGGER IF EXISTS tr_z_limit_comments ON public.activity_comments;
CREATE TRIGGER tr_z_limit_comments BEFORE INSERT ON public.activity_comments
  FOR EACH ROW EXECUTE FUNCTION public.limit_community_writes();

-------------------------------------------------------------------------------
-- 4. Event producers. A notification failure never blocks the original action.
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_message_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_type text;
  v_group text;
  v_sender text := public.display_name(NEW.sender_id);
  v_text text := left(COALESCE(NULLIF(trim(NEW.content), ''), 'Shared a resource'), 200);
  v_user uuid;
  v_count integer;
BEGIN
  SELECT c.type, g.name INTO v_type, v_group
  FROM public.conversations c LEFT JOIN public.study_groups g ON g.id = c.study_group_id
  WHERE c.id = NEW.conversation_id;

  FOR v_user IN
    SELECT p.user_id FROM public.conversation_participants p
    WHERE p.conversation_id = NEW.conversation_id AND p.user_id <> NEW.sender_id
      AND NOT EXISTS (
        SELECT 1 FROM public.conversation_mutes m
        WHERE m.user_id = p.user_id AND m.conversation_id = p.conversation_id
          AND (m.muted_until IS NULL OR m.muted_until > now())
      )
  LOOP
    -- One unread notification per conversation, with a count, instead of one per message.
    WITH removed AS (
      DELETE FROM public.in_app_notifications
      WHERE user_id = v_user AND type = 'message' AND NOT is_read
        AND (conversation_id = NEW.conversation_id OR payload->>'conversation_id' = NEW.conversation_id::text)
      RETURNING COALESCE((payload->>'count')::integer, 1) AS n
    )
    SELECT COALESCE(sum(n), 0) + 1 INTO v_count FROM removed;

    PERFORM public.create_notification(
      v_user, 'message', NEW.sender_id,
      jsonb_build_object('conversation_id', NEW.conversation_id, 'message_id', NEW.id, 'count', v_count, 'tag', 'chat-' || NEW.conversation_id),
      'message:' || NEW.id,
      CASE WHEN v_type = 'group' THEN COALESCE(v_group, 'Group chat') ELSE v_sender END,
      CASE WHEN v_type = 'group' THEN v_sender || ': ' || v_text ELSE v_text END,
      NEW.conversation_id
    );
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Message notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_friendship_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      PERFORM public.create_notification(NEW.addressee_id, 'friend_request', NEW.requester_id,
        jsonb_build_object('friendship_id', NEW.id), 'friend_request:' || NEW.id);
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.in_app_notifications
    WHERE type = 'friend_request' AND user_id = OLD.addressee_id AND payload->>'friendship_id' = OLD.id::text;
    RETURN OLD;
  END IF;

  IF OLD.status = 'pending' AND NEW.status <> 'pending' THEN
    UPDATE public.in_app_notifications SET is_read = true
    WHERE type = 'friend_request' AND user_id = NEW.addressee_id AND payload->>'friendship_id' = NEW.id::text;
    IF NEW.status = 'accepted' THEN
      PERFORM public.create_notification(NEW.requester_id, 'friend_request_accepted', NEW.addressee_id,
        jsonb_build_object('friendship_id', NEW.id), 'friend_accepted:' || NEW.id);
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Friendship notification failed: %', SQLERRM;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Without this, the person who sent a friend request could accept it themselves.
CREATE OR REPLACE FUNCTION public.guard_friendship_changes()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.requester_id <> v_user OR NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'Friend requests must be sent as pending by the requester';
    END IF;
  ELSE
    IF NEW.requester_id <> OLD.requester_id OR NEW.addressee_id <> OLD.addressee_id THEN
      RAISE EXCEPTION 'The people in a friendship cannot be changed';
    END IF;
    IF NEW.status = 'accepted' AND OLD.status <> 'accepted' AND OLD.addressee_id <> v_user THEN
      RAISE EXCEPTION 'Only the person who received a friend request can accept it';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_group_join_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
  v_admin uuid;
BEGIN
  SELECT name INTO v_name FROM public.study_groups WHERE id = NEW.group_id;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending' THEN
      FOR v_admin IN SELECT user_id FROM public.study_group_members WHERE group_id = NEW.group_id AND role IN ('owner', 'admin') LOOP
        PERFORM public.create_notification(v_admin, 'group_join_request', NEW.user_id,
          jsonb_build_object('group_id', NEW.group_id, 'group_name', v_name, 'request_id', NEW.id, 'preview', NULLIF(trim(NEW.message), '')),
          'group_join_request:' || NEW.id);
      END LOOP;
    END IF;
  ELSIF OLD.status = 'pending' AND NEW.status <> 'pending' THEN
    UPDATE public.in_app_notifications SET is_read = true
    WHERE type = 'group_join_request' AND payload->>'request_id' = NEW.id::text;
    IF NEW.status IN ('accepted', 'approved', 'declined') THEN
      PERFORM public.create_notification(NEW.user_id,
        CASE WHEN NEW.status = 'declined' THEN 'group_join_declined' ELSE 'group_join_approved' END,
        NULL, jsonb_build_object('group_id', NEW.group_id, 'group_name', v_name), 'group_join_decision:' || NEW.id);
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Join request notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

-- One row per person and group used to mean someone could only ever be invited once.
-- A declined invitation can be repeated after seven days, the same as a declined join request.
CREATE OR REPLACE FUNCTION public.replace_answered_invite()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM public.study_group_invites
  WHERE group_id = NEW.group_id AND invitee_id = NEW.invitee_id
    AND (status = 'accepted' OR (status = 'declined' AND updated_at < now() - interval '7 days'));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_group_invite()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
BEGIN
  SELECT name INTO v_name FROM public.study_groups WHERE id = NEW.group_id;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.create_notification(NEW.invitee_id, 'group_invite', NEW.inviter_id,
      jsonb_build_object('group_id', NEW.group_id, 'group_name', v_name, 'invite_id', NEW.id), 'group_invite:' || NEW.id);
  ELSIF OLD.status = 'pending' AND NEW.status <> 'pending' THEN
    UPDATE public.in_app_notifications SET is_read = true
    WHERE type = 'group_invite' AND user_id = NEW.invitee_id AND payload->>'invite_id' = NEW.id::text;
    IF NEW.status = 'accepted' THEN
      PERFORM public.create_notification(NEW.inviter_id, 'group_invite_accepted', NEW.invitee_id,
        jsonb_build_object('group_id', NEW.group_id, 'group_name', v_name), 'group_invite_accepted:' || NEW.id);
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Group invite notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_group_membership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_group record;
  v_payload jsonb;
BEGIN
  SELECT id, name, owner_id, privacy INTO v_group FROM public.study_groups
  WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.group_id ELSE NEW.group_id END;
  -- No group row means the whole group is being deleted, which has its own notification.
  IF NOT FOUND THEN RETURN COALESCE(NEW, OLD); END IF;
  v_payload := jsonb_build_object('group_id', v_group.id, 'group_name', v_group.name);

  IF TG_OP = 'INSERT' THEN
    IF NEW.role <> 'owner' THEN
      INSERT INTO public.activity_events (actor_id, type, payload, visibility, group_id)
      VALUES (NEW.user_id, 'group_joined', v_payload,
        CASE WHEN v_group.privacy = 'public' THEN 'friends' ELSE 'group' END,
        CASE WHEN v_group.privacy = 'public' THEN NULL ELSE v_group.id END);
      -- Skip the owner when they let this person in themselves or already heard about the invite.
      IF auth.uid() IS DISTINCT FROM v_group.owner_id AND NOT EXISTS (
        SELECT 1 FROM public.in_app_notifications
        WHERE user_id = v_group.owner_id AND type = 'group_invite_accepted' AND actor_id = NEW.user_id AND created_at = now()
      ) THEN
        PERFORM public.create_notification(v_group.owner_id, 'group_member_joined', NEW.user_id, v_payload);
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS DISTINCT FROM NEW.user_id THEN
      PERFORM public.create_notification(NEW.user_id, 'group_role_changed', auth.uid(), v_payload || jsonb_build_object('role', NEW.role));
    END IF;
  ELSIF auth.uid() IS NOT NULL AND auth.uid() <> OLD.user_id THEN
    PERFORM public.create_notification(OLD.user_id, 'group_member_removed', NULL, v_payload - 'group_id');
  END IF;
  RETURN COALESCE(NEW, OLD);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Group membership notification failed: %', SQLERRM;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_group_deleted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user uuid;
BEGIN
  FOR v_user IN SELECT user_id FROM public.study_group_members WHERE group_id = OLD.id AND user_id IS DISTINCT FROM auth.uid() LOOP
    PERFORM public.create_notification(v_user, 'group_deleted', NULL, jsonb_build_object('group_name', OLD.name), 'group_deleted:' || OLD.id);
  END LOOP;
  RETURN OLD;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Group deletion notification failed: %', SQLERRM;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_group_session()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
  v_type text;
  v_user uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_type := 'group_study_session_scheduled';
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('live', 'cancelled') THEN
    v_type := 'group_session_' || NEW.status;
  ELSIF NEW.scheduled_start IS DISTINCT FROM OLD.scheduled_start THEN
    v_type := 'group_session_updated';
  ELSE
    RETURN NEW;
  END IF;

  SELECT name INTO v_name FROM public.study_groups WHERE id = NEW.group_id;
  FOR v_user IN
    SELECT m.user_id FROM public.study_group_members m
    WHERE m.group_id = NEW.group_id AND m.user_id IS DISTINCT FROM NEW.host_id
      AND NOT EXISTS (
        SELECT 1 FROM public.group_study_session_participants p
        WHERE p.session_id = NEW.id AND p.user_id = m.user_id AND p.status = 'declined'
      )
  LOOP
    PERFORM public.create_notification(v_user, v_type, NEW.host_id,
      jsonb_build_object('group_id', NEW.group_id, 'group_name', v_name, 'session_id', NEW.id, 'title', NEW.title, 'scheduled_start', NEW.scheduled_start),
      v_type || ':' || NEW.id || CASE WHEN v_type = 'group_session_updated' THEN ':' || NEW.scheduled_start ELSE '' END);
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Group session notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_forum_answer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_post record;
  v_payload jsonb;
BEGIN
  SELECT id, title, author_id INTO v_post FROM public.forum_posts WHERE id = NEW.post_id;
  v_payload := jsonb_build_object('post_id', v_post.id, 'title', v_post.title, 'answer_id', NEW.id);
  IF TG_OP = 'INSERT' THEN
    PERFORM public.create_notification(v_post.author_id, 'forum_answer', NEW.author_id, v_payload, 'forum_answer:' || NEW.id);
  ELSIF NEW.is_accepted AND NOT COALESCE(OLD.is_accepted, false) THEN
    PERFORM public.create_notification(NEW.author_id, 'forum_answer_accepted', v_post.author_id, v_payload, 'forum_answer_accepted:' || NEW.id);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Forum notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_forum_votes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_count integer;
  v_target record;
BEGIN
  SELECT count(*) INTO v_count FROM public.forum_votes WHERE target_type = NEW.target_type AND target_id = NEW.target_id;
  IF v_count NOT IN (1, 5, 10, 25, 50, 100, 250, 500) THEN RETURN NEW; END IF;

  IF NEW.target_type = 'answer' THEN
    SELECT a.author_id, p.id AS post_id, p.title, 'answer' AS kind INTO v_target
    FROM public.forum_answers a JOIN public.forum_posts p ON p.id = a.post_id WHERE a.id = NEW.target_id;
  ELSE
    SELECT p.author_id, p.id AS post_id, p.title, 'question' AS kind INTO v_target
    FROM public.forum_posts p WHERE p.id = NEW.target_id;
  END IF;

  IF v_target.author_id IS DISTINCT FROM NEW.user_id THEN
    PERFORM public.create_notification(v_target.author_id, 'forum_upvotes', NULL,
      jsonb_build_object('post_id', v_target.post_id, 'title', v_target.title, 'target', v_target.kind, 'count', v_count),
      'forum_upvotes:' || NEW.target_id || ':' || v_count);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Forum vote notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_match_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_payload jsonb := jsonb_build_object('request_id', NEW.id, 'subject', NEW.subject, 'topic', NEW.topic);
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.create_notification(NEW.tutor_id, 'match_request', NEW.requester_id,
      v_payload || jsonb_build_object('preview', left(NULLIF(trim(NEW.message), ''), 140)), 'match_request:' || NEW.id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE public.in_app_notifications SET is_read = true
    WHERE type = 'match_request' AND user_id = NEW.tutor_id AND payload->>'request_id' = NEW.id::text;
    IF NEW.status IN ('accepted', 'declined') THEN
      PERFORM public.create_notification(NEW.requester_id, 'match_' || NEW.status, NEW.tutor_id, v_payload, 'match_' || NEW.status || ':' || NEW.id);
    ELSIF NEW.status = 'completed' THEN
      PERFORM public.create_notification(NEW.tutor_id, 'match_completed', NEW.requester_id,
        v_payload || jsonb_build_object('rating', NEW.rating), 'match_completed:' || NEW.id);
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Tutoring notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_activity_response()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_owner uuid;
  v_user uuid;
BEGIN
  SELECT actor_id INTO v_owner FROM public.activity_events WHERE id = NEW.activity_id;
  IF TG_TABLE_NAME = 'activity_cheers' THEN
    PERFORM public.create_notification(v_owner, 'activity_cheer', NEW.user_id,
      jsonb_build_object('activity_id', NEW.activity_id), 'cheer:' || NEW.activity_id || ':' || NEW.user_id);
    RETURN NEW;
  END IF;

  FOR v_user IN
    SELECT v_owner UNION SELECT user_id FROM public.activity_comments WHERE activity_id = NEW.activity_id
  LOOP
    PERFORM public.create_notification(v_user, 'activity_comment', NEW.user_id,
      jsonb_build_object('activity_id', NEW.activity_id, 'preview', left(trim(NEW.body), 140), 'own_activity', v_user = v_owner),
      'comment:' || NEW.id);
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Activity notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

-- Same event as the original feed migration, repeated for databases where it was never applied.
CREATE OR REPLACE FUNCTION public.emit_study_session_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO public.activity_events (actor_id, type, payload, visibility)
  VALUES (NEW.user_id, 'session_completed', jsonb_build_object(
    'duration_minutes', COALESCE(NEW.duration_minutes, 25),
    'xp_earned', COALESCE(NEW.xp_earned, 50),
    'subject', COALESCE(NEW.subject, 'General Study')), 'friends');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Study session feed event failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

-- Same curve as src/features/gamification/utils/levelCurve.js.
CREATE OR REPLACE FUNCTION public.xp_level(p_xp integer)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT floor((-1 + sqrt(9 + 4 * GREATEST(COALESCE(p_xp, 0), 0) / 25.0)) / 2)::integer;
$$;

CREATE OR REPLACE FUNCTION public.notify_level_up()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_level integer := public.xp_level(NEW.xp_points);
  v_payload jsonb := jsonb_build_object('level', v_level);
BEGIN
  IF v_level > public.xp_level(OLD.xp_points) AND NOT EXISTS (
    SELECT 1 FROM public.activity_events
    WHERE actor_id = NEW.user_id AND type = 'level_up' AND (payload->>'level')::integer >= v_level
  ) THEN
    INSERT INTO public.activity_events (actor_id, type, payload, visibility) VALUES (NEW.user_id, 'level_up', v_payload, 'friends');
    PERFORM public.create_notification(NEW.user_id, 'level_up', NULL, v_payload, 'level_up:' || v_level);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Level notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_streak_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_payload jsonb := jsonb_build_object('days', NEW.current_streak);
BEGIN
  IF NEW.current_streak > OLD.current_streak AND NEW.current_streak IN (3, 7, 14, 30, 50, 100, 200, 365) THEN
    INSERT INTO public.activity_events (actor_id, type, payload, visibility) VALUES (NEW.user_id, 'streak_milestone', v_payload, 'friends');
    PERFORM public.create_notification(NEW.user_id, 'streak_milestone', NULL, v_payload, 'streak_milestone:' || NEW.current_streak || ':' || current_date);
  END IF;
  IF NEW.freeze_tokens_available < OLD.freeze_tokens_available AND NEW.current_streak > 0 THEN
    PERFORM public.create_notification(NEW.user_id, 'streak_freeze_used', NULL, v_payload, 'streak_freeze_used:' || current_date);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Streak notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

-- Achievements already create a notification, so the feed event is derived from it.
CREATE OR REPLACE FUNCTION public.publish_achievement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO public.activity_events (actor_id, type, payload, visibility)
  VALUES (NEW.user_id, 'achievement_unlocked',
    jsonb_strip_nulls(jsonb_build_object('title', NEW.payload->>'title', 'icon', NEW.payload->>'icon')), 'friends');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Achievement feed event failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status = 'success' THEN
    PERFORM public.create_notification(NEW.user_id, 'payment_success', NULL, '{}'::jsonb, 'payment:' || NEW.id);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Payment notification failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

-- Session, streak and inactivity reminders are pushed by send-notifications. Keep a copy in the inbox.
CREATE OR REPLACE FUNCTION public.copy_reminder_to_inbox()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.create_notification(NEW.user_id, NEW.kind, NULL,
    jsonb_build_object('url', NEW.payload->>'url', 'tag', NEW.payload->>'tag'),
    NEW.dedupe_key, NEW.payload->>'title', NEW.payload->>'body', NULL, 'skipped');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Reminder copy failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

-------------------------------------------------------------------------------
-- 5. Study groups
-------------------------------------------------------------------------------
ALTER TABLE public.study_groups ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Creators could not add themselves (only admins may insert members), so new groups had no owner.
CREATE OR REPLACE FUNCTION public.set_up_new_group()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_owner uuid := COALESCE(NEW.owner_id, NEW.created_by);
BEGIN
  INSERT INTO public.conversations (type, study_group_id, created_by)
  SELECT 'group', NEW.id, v_owner
  WHERE NOT EXISTS (SELECT 1 FROM public.conversations WHERE study_group_id = NEW.id);
  IF v_owner IS NOT NULL THEN
    INSERT INTO public.study_group_members (group_id, user_id, role) VALUES (NEW.id, v_owner, 'owner')
    ON CONFLICT (group_id, user_id) DO UPDATE SET role = 'owner';
  END IF;
  RETURN NEW;
END;
$$;

-- Keeps the group chat and member count in step however someone joins or leaves.
CREATE OR REPLACE FUNCTION public.sync_group_membership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_group uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.group_id ELSE NEW.group_id END;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
    SELECT c.id, NEW.user_id, now() FROM public.conversations c
    WHERE c.study_group_id = v_group
      AND NOT EXISTS (SELECT 1 FROM public.conversation_participants p WHERE p.conversation_id = c.id AND p.user_id = NEW.user_id);
  ELSE
    DELETE FROM public.conversation_participants p USING public.conversations c
    WHERE c.id = p.conversation_id AND c.study_group_id = v_group AND p.user_id = OLD.user_id;
  END IF;
  UPDATE public.study_groups SET member_count = 0 WHERE id = v_group;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- member_count is always computed, so older functions that add 1 can't drift.
CREATE OR REPLACE FUNCTION public.compute_member_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  SELECT count(*) INTO NEW.member_count FROM public.study_group_members WHERE group_id = NEW.id;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.study_group_invites') IS NULL THEN RETURN; END IF;

  -- Invited people could not add themselves to the group, so accepting always failed.
  EXECUTE $f$
    CREATE OR REPLACE FUNCTION public.respond_to_group_invite(p_invite_id uuid, p_accept boolean)
    RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $b$
    DECLARE
      v_invite public.study_group_invites%ROWTYPE;
    BEGIN
      SELECT * INTO v_invite FROM public.study_group_invites
      WHERE id = p_invite_id AND invitee_id = auth.uid() FOR UPDATE;
      IF NOT FOUND OR v_invite.status <> 'pending' THEN
        RETURN jsonb_build_object('success', false, 'error', 'invite_not_available');
      END IF;
      IF p_accept AND EXISTS (SELECT 1 FROM public.study_group_bans WHERE group_id = v_invite.group_id AND user_id = auth.uid()) THEN
        RETURN jsonb_build_object('success', false, 'error', 'banned');
      END IF;

      UPDATE public.study_group_invites
      SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END, updated_at = now()
      WHERE id = p_invite_id;
      IF p_accept THEN
        INSERT INTO public.study_group_members (group_id, user_id, role)
        VALUES (v_invite.group_id, auth.uid(), 'member') ON CONFLICT (group_id, user_id) DO NOTHING;
      END IF;
      RETURN jsonb_build_object('success', true, 'group_id', v_invite.group_id);
    END;
    $b$
  $f$;
  -- Private groups and other people's profiles are hidden from invitees, so names came back empty.
  EXECUTE $f$
    CREATE OR REPLACE FUNCTION public.get_my_group_invites()
    RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $b$
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', i.id, 'group_id', i.group_id, 'created_at', i.created_at,
        'group', jsonb_build_object('id', g.id, 'name', g.name, 'subject', g.subject),
        'inviter', jsonb_build_object('user_id', p.user_id, 'username', p.username, 'full_name', p.full_name)
      ) ORDER BY i.created_at DESC), '[]'::jsonb)
      FROM public.study_group_invites i
      JOIN public.study_groups g ON g.id = i.group_id
      LEFT JOIN public.profiles p ON p.user_id = i.inviter_id
      WHERE i.invitee_id = auth.uid() AND i.status = 'pending';
    $b$
  $f$;
  -- An invitee may answer through the function above, not by rewriting the row.
  EXECUTE 'DROP POLICY IF EXISTS "Invitees can respond to group invites" ON public.study_group_invites';
  EXECUTE 'REVOKE ALL ON FUNCTION public.respond_to_group_invite(uuid, boolean) FROM PUBLIC, anon';
  EXECUTE 'REVOKE ALL ON FUNCTION public.get_my_group_invites() FROM PUBLIC, anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.respond_to_group_invite(uuid, boolean) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_my_group_invites() TO authenticated';
END;
$$;

-- The previous version failed for every member: it ordered outside jsonb_agg and read
-- xp_points from a view that does not have it.
CREATE OR REPLACE FUNCTION public.get_group_overview(p_group_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_group public.study_groups%ROWTYPE;
  v_role text;
  v_summary jsonb;
  v_members jsonb;
  v_rankings jsonb;
  v_sessions jsonb;
  v_requests jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_group FROM public.study_groups WHERE id = p_group_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'group_not_found'); END IF;
  SELECT role INTO v_role FROM public.study_group_members WHERE group_id = p_group_id AND user_id = auth.uid();

  -- Hidden groups are not acknowledged to people outside them.
  IF v_role IS NULL AND v_group.privacy = 'hidden' THEN
    RETURN jsonb_build_object('success', false, 'error', 'group_not_found');
  END IF;

  v_summary := jsonb_build_object('id', v_group.id, 'name', v_group.name, 'description', v_group.description,
    'subject', v_group.subject, 'privacy', v_group.privacy, 'member_count', v_group.member_count, 'owner_id', v_group.owner_id);
  IF v_role IS NULL THEN
    RETURN jsonb_build_object('success', true, 'is_member', false, 'group', v_summary);
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'id', m.id, 'user_id', m.user_id, 'role', m.role, 'joined_at', m.joined_at,
    'profile', jsonb_build_object('user_id', m.user_id, 'username', p.username, 'full_name', p.full_name,
      'user_img', to_jsonb(p)->>'user_img', 'xp_points', COALESCE(p.xp_points, 0), 'level', public.xp_level(p.xp_points))
  ) ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.joined_at) INTO v_members
  FROM public.study_group_members m LEFT JOIN public.profiles p ON p.user_id = m.user_id
  WHERE m.group_id = p_group_id;

  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.xp_points DESC) INTO v_rankings FROM (
    SELECT m.user_id, p.full_name, p.username, to_jsonb(p)->>'user_img' AS user_img, COALESCE(p.xp_points, 0) AS xp_points
    FROM public.study_group_members m JOIN public.profiles p ON p.user_id = m.user_id
    WHERE m.group_id = p_group_id ORDER BY COALESCE(p.xp_points, 0) DESC LIMIT 10
  ) r;

  SELECT jsonb_agg(jsonb_build_object('id', s.id, 'group_id', s.group_id, 'title', s.title, 'subject', s.subject,
    'scheduled_start', s.scheduled_start, 'duration_minutes', s.duration_minutes, 'status', s.status) ORDER BY s.scheduled_start) INTO v_sessions
  FROM public.group_study_sessions s WHERE s.group_id = p_group_id;

  IF v_role IN ('owner', 'admin') THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id, 'user_id', r.user_id, 'message', r.message, 'created_at', r.created_at,
      'profile', jsonb_build_object('user_id', r.user_id, 'username', p.username, 'full_name', p.full_name,
        'user_img', to_jsonb(p)->>'user_img', 'xp_points', COALESCE(p.xp_points, 0), 'level', public.xp_level(p.xp_points))
    ) ORDER BY r.created_at DESC), '[]'::jsonb) INTO v_requests
    FROM public.study_group_join_requests r LEFT JOIN public.profiles p ON p.user_id = r.user_id
    WHERE r.group_id = p_group_id AND r.status = 'pending';
  END IF;

  RETURN jsonb_build_object('success', true, 'is_member', true, 'my_role', v_role, 'group', v_summary,
    'conversation_id', (SELECT id FROM public.conversations WHERE study_group_id = p_group_id ORDER BY created_at LIMIT 1),
    'members', COALESCE(v_members, '[]'::jsonb), 'rankings', COALESCE(v_rankings, '[]'::jsonb),
    'sessions', COALESCE(v_sessions, '[]'::jsonb), 'pending_requests', v_requests);
END;
$$;
REVOKE ALL ON FUNCTION public.get_group_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_overview(uuid) TO authenticated;

-- "id" was ambiguous between the output column and the join-request table, so Discover failed.
DO $$
DECLARE
  f record;
BEGIN
  SELECT p.oid, p.prosrc INTO f FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
  WHERE p.oid = to_regprocedure('public.get_explore_groups(text,text,text,integer,integer)') AND l.lanname = 'plpgsql';
  IF FOUND AND f.prosrc NOT LIKE '%#variable_conflict%' THEN
    EXECUTE replace(pg_get_functiondef(f.oid), f.prosrc, E'\n#variable_conflict use_column' || f.prosrc);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_friend_suggestions(p_limit integer DEFAULT 6)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH me AS (SELECT auth.uid() AS id),
  links AS (
    SELECT CASE WHEN f.requester_id = me.id THEN f.addressee_id ELSE f.requester_id END AS user_id, f.status
    FROM public.friendships f, me WHERE me.id IN (f.requester_id, f.addressee_id)
  ),
  mutual AS (
    SELECT CASE WHEN f.requester_id = l.user_id THEN f.addressee_id ELSE f.requester_id END AS user_id, count(*)::integer AS n
    FROM links l JOIN public.friendships f ON f.status = 'accepted' AND l.user_id IN (f.requester_id, f.addressee_id)
    WHERE l.status = 'accepted' GROUP BY 1
  ),
  shared AS (
    SELECT o.user_id, count(*)::integer AS n
    FROM me JOIN public.study_group_members m ON m.user_id = me.id
    JOIN public.study_group_members o ON o.group_id = m.group_id GROUP BY 1
  ),
  ranked AS (
    SELECT p.user_id, p.username, p.full_name, to_jsonb(p)->>'user_img' AS user_img, public.xp_level(p.xp_points) AS level,
      COALESCE(mutual.n, 0) AS mutual_friends, COALESCE(shared.n, 0) AS shared_groups,
      (SELECT count(*)::integer FROM unnest(p.subjects) s WHERE s = ANY (mine.subjects)) AS shared_subjects
    FROM public.profiles p
    JOIN me ON p.user_id <> me.id
    JOIN public.profiles mine ON mine.user_id = me.id
    LEFT JOIN mutual ON mutual.user_id = p.user_id
    LEFT JOIN shared ON shared.user_id = p.user_id
    WHERE p.onboarding_completed AND NOT EXISTS (SELECT 1 FROM links WHERE links.user_id = p.user_id)
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb) FROM (
    SELECT * FROM ranked WHERE mutual_friends + shared_groups + shared_subjects > 0
    ORDER BY mutual_friends * 3 + shared_groups * 2 + shared_subjects DESC, user_id
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 6), 1), 20)
  ) s;
$$;
REVOKE ALL ON FUNCTION public.get_friend_suggestions(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_friend_suggestions(integer) TO authenticated;

-------------------------------------------------------------------------------
-- 6. Scheduled notifications
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_local_time(p_at timestamptz, p_timezone text)
RETURNS timestamp LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN p_at AT TIME ZONE COALESCE(NULLIF(p_timezone, ''), 'UTC');
EXCEPTION WHEN OTHERS THEN
  RETURN p_at AT TIME ZONE 'UTC';
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_scheduled_notifications(p_now timestamptz DEFAULT now())
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r record;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('queue_scheduled_notifications')) THEN RETURN; END IF;

  -- Planner reminders. Anything over an hour late is closed without notifying.
  IF to_regclass('public.planner_reminders') IS NOT NULL THEN
    FOR r IN
      UPDATE public.planner_reminders pr SET sent_at = p_now, status = 'sent'
      FROM public.planner_activities a
      LEFT JOIN public.profiles p ON p.user_id = a.user_id
      LEFT JOIN public.notification_preferences np ON np.user_id = a.user_id
      WHERE a.id = pr.activity_id AND pr.sent_at IS NULL AND pr.remind_at <= p_now
      RETURNING pr.id, pr.user_id, pr.remind_at, a.title, a.type, a.status,
        public.user_local_time(pr.occurrence_start_at, COALESCE(p.timezone, a.timezone)) AS starts,
        COALESCE(np.planner_reminders, true) AS wanted
    LOOP
      IF r.wanted AND r.status = 'scheduled' AND r.remind_at > p_now - interval '1 hour' THEN
        PERFORM public.create_notification(r.user_id, 'planner_reminder', NULL, jsonb_build_object('url', '/Planner'),
          'planner:' || r.id || ':' || extract(epoch FROM r.remind_at)::bigint,
          CASE WHEN r.type = 'deadline' THEN 'Deadline: ' ELSE 'Coming up: ' END || r.title,
          CASE WHEN r.type = 'deadline' THEN 'Due ' ELSE 'Starts ' END || to_char(r.starts, 'Dy DD Mon "at" HH24:MI'));
      END IF;
    END LOOP;
  END IF;

  -- Group sessions: 30 minutes before, 15 minutes before, and at the start.
  IF to_regclass('public.group_study_sessions') IS NOT NULL THEN
    FOR r IN
      SELECT m.user_id, s.id, s.title, s.group_id, g.name AS group_name, o.mins
      FROM public.group_study_sessions s
      JOIN public.study_groups g ON g.id = s.group_id
      JOIN public.study_group_members m ON m.group_id = s.group_id
      CROSS JOIN (VALUES (30), (15), (0)) AS o(mins)
      LEFT JOIN public.notification_preferences np ON np.user_id = m.user_id
      WHERE s.scheduled_start BETWEEN p_now - interval '5 minutes' AND p_now + interval '31 minutes'
        AND s.status IN ('scheduled', 'live')
        AND p_now >= s.scheduled_start - make_interval(mins => o.mins)
        AND p_now < s.scheduled_start - make_interval(mins => o.mins) + interval '5 minutes'
        AND COALESCE(np.group_reminders_enabled, true)
        AND CASE o.mins WHEN 30 THEN COALESCE(np.group_reminder_30m, true) WHEN 15 THEN COALESCE(np.group_reminder_15m, true) ELSE COALESCE(np.group_reminder_0m, true) END
        AND NOT EXISTS (SELECT 1 FROM public.group_study_session_participants p WHERE p.session_id = s.id AND p.user_id = m.user_id AND p.status = 'declined')
    LOOP
      PERFORM public.create_notification(r.user_id, 'group_session_reminder', NULL,
        jsonb_build_object('url', '/community/groups?groupId=' || r.group_id || '&tab=sessions', 'session_id', r.id, 'tag', r.id || '-' || r.mins),
        'group_session:' || r.id || ':' || r.mins,
        CASE WHEN r.mins = 0 THEN 'Group session starting now' ELSE 'Group session in ' || r.mins || ' minutes' END,
        COALESCE(r.title, 'Study session') || ' · ' || r.group_name);
    END LOOP;
  END IF;

  -- The rest is once a day or less, so it only runs every 15 minutes.
  IF extract(minute FROM p_now)::integer % 15 <> 0 THEN RETURN; END IF;

  -- Flashcards due today, between 16:00 and 20:00 local time.
  IF to_regclass('public.flashcard_schedules') IS NOT NULL THEN
    FOR r IN
      SELECT d.user_id, d.due, t.local_now::date AS local_day
      FROM (SELECT user_id, count(*) AS due FROM public.flashcard_schedules WHERE due_at <= p_now GROUP BY user_id) d
      JOIN public.profiles p ON p.user_id = d.user_id
      LEFT JOIN public.notification_preferences np ON np.user_id = d.user_id
      CROSS JOIN LATERAL (SELECT public.user_local_time(p_now, p.timezone) AS local_now) t
      WHERE COALESCE(np.flashcard_reminders, true) AND extract(hour FROM t.local_now) BETWEEN 16 AND 19
    LOOP
      PERFORM public.create_notification(r.user_id, 'flashcards_due', NULL, jsonb_build_object('url', '/review', 'tag', 'flashcards-due'),
        'flashcards_due:' || r.local_day,
        r.due || CASE WHEN r.due = 1 THEN ' flashcard' ELSE ' flashcards' END || ' ready to review',
        'A quick review now helps you remember them for longer.');
    END LOOP;
  END IF;

  -- Weekly summary, Sunday from 18:00 local time.
  IF to_regclass('public.study_history') IS NOT NULL THEN
    FOR r IN
      SELECT h.user_id, count(*) AS sessions, COALESCE(sum(h.duration_minutes), 0)::integer AS minutes, t.local_now::date AS local_day
      FROM public.study_history h
      JOIN public.profiles p ON p.user_id = h.user_id
      LEFT JOIN public.notification_preferences np ON np.user_id = h.user_id
      CROSS JOIN LATERAL (SELECT public.user_local_time(p_now, p.timezone) AS local_now) t
      WHERE h.completed_at > p_now - interval '7 days' AND COALESCE(np.weekly_summary, true)
        AND extract(dow FROM t.local_now) = 0 AND extract(hour FROM t.local_now) BETWEEN 18 AND 20
      GROUP BY h.user_id, t.local_now::date
    LOOP
      PERFORM public.create_notification(r.user_id, 'weekly_summary', NULL, jsonb_build_object('url', '/Progress'),
        'weekly_summary:' || r.local_day, 'Your study week',
        'You studied for ' || CASE WHEN r.minutes >= 60 THEN r.minutes / 60 || 'h ' ELSE '' END || r.minutes % 60 || 'm across '
          || r.sessions || CASE WHEN r.sessions = 1 THEN ' session.' ELSE ' sessions.' END);
    END LOOP;
  END IF;

  -- Paid plans ending within three days.
  IF to_regclass('public.subscriptions') IS NOT NULL THEN
    FOR r IN
      SELECT user_id, plan_id, current_period_end FROM public.subscriptions
      WHERE status = 'active' AND plan_id <> 'free' AND current_period_end BETWEEN p_now AND p_now + interval '3 days'
    LOOP
      PERFORM public.create_notification(r.user_id, 'subscription_ending', NULL,
        jsonb_build_object('plan', initcap(r.plan_id), 'ends_on', to_char(r.current_period_end, 'DD Mon')),
        'subscription_ending:' || r.current_period_end::date);
    END LOOP;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_scheduled_notifications(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_scheduled_notifications(timestamptz) TO service_role;

-------------------------------------------------------------------------------
-- 7. Attach triggers, realtime and the schedule
-------------------------------------------------------------------------------
DO $$
DECLARE
  t record;
  v_table text;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('messages', 'tr_on_message_insert', 'AFTER INSERT', 'handle_new_message_notification'),
    ('friendships', 'tr_guard_friendship', 'BEFORE INSERT OR UPDATE', 'guard_friendship_changes'),
    ('friendships', 'tr_on_friendship_change', 'AFTER INSERT OR UPDATE OR DELETE', 'handle_friendship_notification'),
    ('study_group_join_requests', 'tr_notify_group_join_request', 'AFTER INSERT OR UPDATE OF status', 'notify_group_join_request'),
    ('study_group_invites', 'tr_replace_answered_invite', 'BEFORE INSERT', 'replace_answered_invite'),
    ('study_group_invites', 'tr_notify_group_invite', 'AFTER INSERT OR UPDATE OF status', 'notify_group_invite'),
    ('study_groups', 'tr_compute_member_count', 'BEFORE UPDATE', 'compute_member_count'),
    ('study_groups', 'tr_set_up_new_group', 'AFTER INSERT', 'set_up_new_group'),
    ('study_groups', 'tr_notify_group_deleted', 'BEFORE DELETE', 'notify_group_deleted'),
    ('study_group_members', 'tr_a_sync_group_membership', 'AFTER INSERT OR DELETE', 'sync_group_membership'),
    ('study_group_members', 'tr_notify_group_membership', 'AFTER INSERT OR UPDATE OR DELETE', 'notify_group_membership'),
    ('group_study_sessions', 'tr_notify_group_session', 'AFTER INSERT OR UPDATE', 'notify_group_session'),
    ('forum_answers', 'tr_notify_forum_answer', 'AFTER INSERT OR UPDATE OF is_accepted', 'notify_forum_answer'),
    ('forum_votes', 'tr_notify_forum_votes', 'AFTER INSERT', 'notify_forum_votes'),
    ('match_requests', 'tr_notify_match_request', 'AFTER INSERT OR UPDATE OF status', 'notify_match_request'),
    ('activity_cheers', 'tr_notify_activity_cheer', 'AFTER INSERT', 'notify_activity_response'),
    ('activity_comments', 'tr_notify_activity_comment', 'AFTER INSERT', 'notify_activity_response'),
    ('study_history', 'trigger_emit_study_session_activity', 'AFTER INSERT', 'emit_study_session_activity'),
    ('profiles', 'tr_notify_level_up', 'AFTER UPDATE OF xp_points', 'notify_level_up'),
    ('users_streaks', 'tr_notify_streak_change', 'AFTER UPDATE', 'notify_streak_change'),
    ('payments', 'tr_notify_payment', 'AFTER INSERT OR UPDATE OF status', 'notify_payment'),
    ('notification_log', 'tr_copy_reminder_to_inbox', 'AFTER INSERT', 'copy_reminder_to_inbox')
  ) AS v(tbl, trg, timing, fn)
  LOOP
    IF to_regclass('public.' || t.tbl) IS NULL THEN
      RAISE NOTICE 'Table % does not exist; skipping its notifications', t.tbl;
      CONTINUE;
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t.trg, t.tbl);
    EXECUTE format('CREATE TRIGGER %I %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.%I()', t.trg, t.timing, t.tbl, t.fn);
  END LOOP;

  DROP TRIGGER IF EXISTS tr_publish_achievement ON public.in_app_notifications;
  CREATE TRIGGER tr_publish_achievement AFTER INSERT ON public.in_app_notifications
    FOR EACH ROW WHEN (NEW.type = 'achievement_unlocked') EXECUTE FUNCTION public.publish_achievement();

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables) THEN
    FOREACH v_table IN ARRAY ARRAY['in_app_notifications', 'activity_events', 'activity_cheers', 'activity_comments',
      'friendships', 'study_groups', 'study_group_members', 'study_group_join_requests', 'study_group_invites',
      'group_study_sessions', 'group_study_session_participants']
    LOOP
      IF to_regclass('public.' || v_table) IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;

  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = 'queue-scheduled-notifications';
    PERFORM cron.schedule('queue-scheduled-notifications', '* * * * *', 'SELECT public.queue_scheduled_notifications()');
  END IF;
END;
$$;

-- Repair groups created while the creator could not be added as owner.
INSERT INTO public.conversations (type, study_group_id, created_by)
SELECT 'group', g.id, COALESCE(g.owner_id, g.created_by) FROM public.study_groups g
WHERE NOT EXISTS (SELECT 1 FROM public.conversations c WHERE c.study_group_id = g.id);
INSERT INTO public.study_group_members (group_id, user_id, role)
SELECT g.id, COALESCE(g.owner_id, g.created_by), 'owner' FROM public.study_groups g
WHERE COALESCE(g.owner_id, g.created_by) IS NOT NULL
ON CONFLICT (group_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, last_read_at)
SELECT c.id, m.user_id, now() FROM public.conversations c JOIN public.study_group_members m ON m.group_id = c.study_group_id
WHERE NOT EXISTS (SELECT 1 FROM public.conversation_participants p WHERE p.conversation_id = c.id AND p.user_id = m.user_id);

NOTIFY pgrst, 'reload schema';
COMMIT;
