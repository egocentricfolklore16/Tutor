-- Launch repair.
-- The app calls tables, columns and functions from earlier files in this folder that never
-- reached the live database. This brings the database level with the app. It is safe to run
-- more than once, deletes no rows, and is all-or-nothing.

BEGIN;

-------------------------------------------------------------------------------
-- 1. Finishing or deleting a course must not erase what the student made in it
-------------------------------------------------------------------------------
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['session_notes', 'session_flashcards', 'session_resources', 'session_quizzes', 'ai_conversations'] LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN session_id DROP NOT NULL', v_table);
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_table, v_table || '_session_id_fkey');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (session_id) REFERENCES public."Study"(id) ON DELETE SET NULL',
      v_table, v_table || '_session_id_fkey');
  END LOOP;
END;
$$;

-------------------------------------------------------------------------------
-- 2. Pause and resume
-------------------------------------------------------------------------------
ALTER TABLE public."Study"
  ADD COLUMN IF NOT EXISTS elapsed_seconds integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_active_at timestamptz;

-------------------------------------------------------------------------------
-- 3. Finishing sessions, rewards, streaks and streak freezes
--    (from 20261223182900_lock_down_rewards_and_streaks.sql)
-------------------------------------------------------------------------------
ALTER TABLE public.users_streaks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage their streak" ON public.users_streaks;
DROP POLICY IF EXISTS "Users read own streak" ON public.users_streaks;
CREATE POLICY "Users read own streak"
  ON public.users_streaks
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DO $$
DECLARE
  v_signature text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.award_user_rewards(uuid,integer,integer)',
    'public.record_study_activity(text,integer)',
    'public.check_stale_streak(text,integer)',
    'public.update_user_streak(uuid,text,integer)'
  ]
  LOOP
    IF to_regprocedure(v_signature) IS NOT NULL THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated',
        v_signature
      );
    END IF;
  END LOOP;

  IF to_regprocedure(
    'public.complete_study_session(bigint,integer,integer,jsonb,text,integer)'
  ) IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.complete_study_session(bigint,integer,integer,jsonb,text,integer) FROM PUBLIC, anon, authenticated';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.study_reward_activity (
  session_id bigint PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  active_seconds integer NOT NULL DEFAULT 0 CHECK (active_seconds >= 0),
  last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.study_reward_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.study_reward_activity FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.study_reward_daily_totals (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reward_date date NOT NULL,
  xp_awarded integer NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
  gems_awarded integer NOT NULL DEFAULT 0 CHECK (gems_awarded >= 0),
  PRIMARY KEY (user_id, reward_date)
);

ALTER TABLE public.study_reward_daily_totals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.study_reward_daily_totals FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.user_streak_timezones (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  timezone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_streak_timezones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_streak_timezones FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_user_streak_timezone()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_timezone text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT timezone INTO v_timezone
  FROM public.user_streak_timezones
  WHERE user_id = v_user_id;

  IF v_timezone IS NOT NULL THEN
    RETURN v_timezone;
  END IF;

  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM pg_timezone_names
      WHERE name = NULLIF(p.timezone, '')
    ) THEN p.timezone
    ELSE 'UTC'
  END
  INTO v_timezone
  FROM public.profiles p
  WHERE p.user_id = v_user_id;

  RETURN COALESCE(v_timezone, 'UTC');
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_streak_timezone() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_streak_timezone() TO authenticated;

CREATE OR REPLACE FUNCTION public.track_study_reward_activity(
  p_session_id bigint,
  p_is_resume boolean DEFAULT false
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_duration_seconds integer;
  v_active_seconds integer;
  v_timezone text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT GREATEST(0, round(COALESCE("Duration", 0) * 3600)::integer)
  INTO v_duration_seconds
  FROM public."Study"
  WHERE id = p_session_id
    AND user_id = v_user_id
    AND session_status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active study session not found';
  END IF;

  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM pg_timezone_names
      WHERE name = NULLIF(p.timezone, '')
    ) THEN p.timezone
    ELSE 'UTC'
  END
  INTO v_timezone
  FROM public.profiles p
  WHERE p.user_id = v_user_id;

  INSERT INTO public.user_streak_timezones (user_id, timezone)
  VALUES (v_user_id, COALESCE(v_timezone, 'UTC'))
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.study_reward_activity (session_id, user_id)
  VALUES (p_session_id, v_user_id)
  ON CONFLICT (session_id) DO UPDATE
  SET active_seconds = LEAST(
        v_duration_seconds,
        public.study_reward_activity.active_seconds
          + CASE
              WHEN p_is_resume THEN 0
              ELSE LEAST(
                30,
                GREATEST(
                  0,
                  floor(extract(epoch FROM (
                    now() - public.study_reward_activity.last_heartbeat_at
                  )))::integer
                )
              )
            END
      ),
      last_heartbeat_at = now()
  WHERE public.study_reward_activity.user_id = v_user_id
  RETURNING active_seconds INTO v_active_seconds;

  IF v_active_seconds IS NULL THEN
    RAISE EXCEPTION 'Study reward activity belongs to another user';
  END IF;

  RETURN v_active_seconds;
END;
$$;

REVOKE ALL ON FUNCTION public.track_study_reward_activity(bigint, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_study_reward_activity(bigint, boolean)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_study_session_v2(
  p_session_id bigint,
  p_timeline jsonb DEFAULT '[]'::jsonb
)
RETURNS TABLE (
  history_id uuid,
  current_streak integer,
  longest_streak integer,
  xp_points integer,
  gems integer,
  xp_earned integer,
  gems_earned integer,
  duration_minutes integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_session public."Study"%ROWTYPE;
  v_activity public.study_reward_activity%ROWTYPE;
  v_history_id uuid := gen_random_uuid();
  v_streak record;
  v_timezone text;
  v_reward_date date;
  v_xp_earned integer;
  v_gems_earned integer;
  v_xp_points integer;
  v_gems integer;
  v_duration_minutes integer;
  v_required integer;
  v_has_activity boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_timeline IS NOT NULL AND octet_length(p_timeline::text) > 65536 THEN
    RAISE EXCEPTION 'Study timeline is too large';
  END IF;

  SELECT * INTO v_session
  FROM public."Study"
  WHERE id = p_session_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study session not found, not yours, or already completed';
  END IF;

  SELECT * INTO v_activity
  FROM public.study_reward_activity
  WHERE session_id = p_session_id AND user_id = v_user_id
  FOR UPDATE;

  v_has_activity := FOUND;
  -- Ten minutes, or 90% of the planned time for sessions shorter than that.
  v_required := LEAST(600, floor(COALESCE(v_session."Duration", 0) * 3600 * 0.9)::integer);
  IF NOT v_has_activity OR v_activity.active_seconds < v_required THEN
    RAISE EXCEPTION 'STUDY_TIME_TOO_SHORT'
      USING DETAIL = GREATEST(1, ceil((v_required - COALESCE(v_activity.active_seconds, 0)) / 60.0))::text;
  END IF;

  SELECT timezone INTO v_timezone
  FROM public.user_streak_timezones
  WHERE user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Study timezone was not anchored';
  END IF;

  v_reward_date := (now() AT TIME ZONE v_timezone)::date
    - CASE
        WHEN extract(hour FROM (now() AT TIME ZONE v_timezone)) < 3 THEN 1
        ELSE 0
      END;

  INSERT INTO public.study_reward_daily_totals (user_id, reward_date)
  VALUES (v_user_id, v_reward_date)
  ON CONFLICT (user_id, reward_date) DO NOTHING;

  PERFORM 1
  FROM public.study_reward_daily_totals
  WHERE user_id = v_user_id AND reward_date = v_reward_date
  FOR UPDATE;

  SELECT LEAST(50, GREATEST(0, 200 - xp_awarded)),
         LEAST(5, GREATEST(0, 20 - gems_awarded))
  INTO v_xp_earned, v_gems_earned
  FROM public.study_reward_daily_totals
  WHERE user_id = v_user_id AND reward_date = v_reward_date;

  v_duration_minutes := floor(v_activity.active_seconds / 60.0)::integer;

  INSERT INTO public.study_history (
    id, user_id, subject, topic, duration_minutes,
    started_at, completed_at, status, xp_earned, timeline
  )
  VALUES (
    v_history_id,
    v_user_id,
    COALESCE(v_session."Subject", 'Untitled subject'),
    COALESCE(v_session."Topic", 'No topic provided'),
    v_duration_minutes,
    now() - make_interval(secs => v_activity.active_seconds),
    now(),
    'completed',
    v_xp_earned,
    CASE WHEN jsonb_typeof(p_timeline) = 'array' THEN p_timeline ELSE '[]'::jsonb END
  );

  INSERT INTO public.study_pomodoros (session_id, user_id)
  VALUES (p_session_id, v_user_id);

  SELECT * INTO v_streak
  FROM public.record_study_activity(v_timezone, 3);

  UPDATE public.profiles
  SET xp_points = COALESCE(profiles.xp_points, 0) + v_xp_earned,
      gems = COALESCE(profiles.gems, 0) + v_gems_earned,
      updated_at = now()
  WHERE user_id = v_user_id
  RETURNING profiles.xp_points, profiles.gems
  INTO v_xp_points, v_gems;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  UPDATE public.study_reward_daily_totals
  SET xp_awarded = xp_awarded + v_xp_earned,
      gems_awarded = gems_awarded + v_gems_earned
  WHERE user_id = v_user_id AND reward_date = v_reward_date;

  DELETE FROM public."Study"
  WHERE id = p_session_id AND user_id = v_user_id;

  DELETE FROM public.study_reward_activity
  WHERE session_id = p_session_id AND user_id = v_user_id;

  RETURN QUERY
  SELECT v_history_id,
         v_streak.current_streak,
         v_streak.longest_streak,
         v_xp_points,
         v_gems,
         v_xp_earned,
         v_gems_earned,
         v_duration_minutes;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_study_session_v2(bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_study_session_v2(bigint, jsonb)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.purchase_streak_freeze()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_tokens integer;
  v_balance integer;
  v_has_freeze_tokens boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO public.users_streaks (user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT COALESCE(freeze_tokens_available, 0)
  INTO v_tokens
  FROM public.users_streaks
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF v_tokens >= 2 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Maximum freeze token capacity reached');
  END IF;

  UPDATE public.profiles
  SET gems = gems - 50,
      updated_at = now()
  WHERE user_id = v_user_id AND gems >= 50
  RETURNING gems INTO v_balance;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough gems');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.users_streaks'::regclass
      AND attname = 'freeze_tokens'
      AND NOT attisdropped
  ) INTO v_has_freeze_tokens;

  IF v_has_freeze_tokens THEN
    UPDATE public.users_streaks
    SET freeze_tokens_available = COALESCE(freeze_tokens_available, 0) + 1,
        freeze_tokens = COALESCE(freeze_tokens, 0) + 1,
        updated_at = now()
    WHERE user_id = v_user_id
    RETURNING freeze_tokens_available INTO v_tokens;
  ELSE
    UPDATE public.users_streaks
    SET freeze_tokens_available = COALESCE(freeze_tokens_available, 0) + 1,
        updated_at = now()
    WHERE user_id = v_user_id
    RETURNING freeze_tokens_available INTO v_tokens;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'gems', v_balance,
    'freeze_tokens', v_tokens
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_streak_freeze()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_streak_freeze()
  TO authenticated;

-- Every finished session used to be recorded as half an hour, whatever its real length.
CREATE OR REPLACE FUNCTION public.update_daily_session_tracking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_timezone text;
  v_hours numeric;
BEGIN
  SELECT z.name INTO v_timezone FROM public.profiles p JOIN pg_timezone_names z ON z.name = p.timezone
  WHERE p.user_id = NEW.user_id;
  SELECT a.active_seconds / 3600.0 INTO v_hours FROM public.study_reward_activity a
  WHERE a.session_id = NEW.session_id AND a.user_id = NEW.user_id;

  -- The study day ends at 03:00, as it does for streaks and quests.
  INSERT INTO public.daily_session_tracking (user_id, activity_date, sessions_completed, total_study_hours)
  VALUES (NEW.user_id, ((now() AT TIME ZONE COALESCE(v_timezone, 'UTC')) - interval '3 hours')::date, 1, COALESCE(v_hours, 0))
  ON CONFLICT (user_id, activity_date) DO UPDATE
  SET sessions_completed = COALESCE(daily_session_tracking.sessions_completed, 0) + 1,
      total_study_hours = COALESCE(daily_session_tracking.total_study_hours, 0) + EXCLUDED.total_study_hours,
      updated_at = now();
  RETURN NEW;
END;
$$;

-- Students could write their own history rows, including the XP the leaderboard adds up.
DROP POLICY IF EXISTS "Users manage their study history" ON public.study_history;
DROP POLICY IF EXISTS "Users read their study history" ON public.study_history;
DROP POLICY IF EXISTS "Users delete their study history" ON public.study_history;
CREATE POLICY "Users read their study history" ON public.study_history
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users delete their study history" ON public.study_history
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- The stored level, shown to friends and on the leaderboard, was not kept in step with XP.
CREATE OR REPLACE FUNCTION public.sync_profile_level()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.level := GREATEST(1, public.xp_level(NEW.xp_points));
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS tr_sync_profile_level ON public.profiles;
CREATE TRIGGER tr_sync_profile_level BEFORE UPDATE OF xp_points ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_level();
-- (the old level_up feed trigger must go first, see section 7, or this would post to the feed)
DROP TRIGGER IF EXISTS feed_level_up ON public.profiles;
UPDATE public.profiles SET level = GREATEST(1, public.xp_level(xp_points))
WHERE level IS DISTINCT FROM GREATEST(1, public.xp_level(xp_points));

-------------------------------------------------------------------------------
-- 4. Study group invitations
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.study_group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.study_groups(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT unique_pending_group_invite UNIQUE (group_id, invitee_id),
  CONSTRAINT study_group_invites_not_self CHECK (inviter_id <> invitee_id)
);
CREATE INDEX IF NOT EXISTS study_group_invites_invitee_idx ON public.study_group_invites (invitee_id, status);
ALTER TABLE public.study_group_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.study_group_invites FROM anon, authenticated;
GRANT SELECT, INSERT ON public.study_group_invites TO authenticated;

DROP POLICY IF EXISTS "Users can view group invites relevant to them" ON public.study_group_invites;
CREATE POLICY "Users can view group invites relevant to them" ON public.study_group_invites
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IN (inviter_id, invitee_id) OR public.is_group_member(group_id, (SELECT auth.uid())));
DROP POLICY IF EXISTS "Group members can send invites" ON public.study_group_invites;
CREATE POLICY "Group members can send invites" ON public.study_group_invites
  FOR INSERT TO authenticated
  WITH CHECK (inviter_id = (SELECT auth.uid()) AND status = 'pending' AND public.is_group_member(group_id, (SELECT auth.uid())));
DROP POLICY IF EXISTS "Invitees can respond to group invites" ON public.study_group_invites;

-- Accepting goes through this function because invited people cannot add themselves to a group.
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
$b$;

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
$b$;

REVOKE ALL ON FUNCTION public.respond_to_group_invite(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_group_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_group_invite(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_group_invites() TO authenticated;

DROP TRIGGER IF EXISTS tr_replace_answered_invite ON public.study_group_invites;
CREATE TRIGGER tr_replace_answered_invite BEFORE INSERT ON public.study_group_invites
  FOR EACH ROW EXECUTE FUNCTION public.replace_answered_invite();
DROP TRIGGER IF EXISTS tr_notify_group_invite ON public.study_group_invites;
CREATE TRIGGER tr_notify_group_invite AFTER INSERT OR UPDATE OF status ON public.study_group_invites
  FOR EACH ROW EXECUTE FUNCTION public.notify_group_invite();

-------------------------------------------------------------------------------
-- 5. Chat: replies, editing, reactions and pinned messages
-------------------------------------------------------------------------------
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_edited boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS messages_reply_to_idx ON public.messages (reply_to_message_id) WHERE reply_to_message_id IS NOT NULL;

-- People may correct the text of their own messages, and nothing else about them.
REVOKE UPDATE ON public.messages FROM anon, authenticated;
GRANT UPDATE (content, is_edited) ON public.messages TO authenticated;
DROP POLICY IF EXISTS messages_update_own ON public.messages;
CREATE POLICY messages_update_own ON public.messages FOR UPDATE TO authenticated
  USING (sender_id = (SELECT auth.uid()) AND public.is_conversation_participant(conversation_id, (SELECT auth.uid())))
  WITH CHECK (sender_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.message_reactions (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS message_reactions_conversation_idx ON public.message_reactions (conversation_id);

CREATE TABLE IF NOT EXISTS public.pinned_messages (
  message_id uuid PRIMARY KEY REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  pinned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pinned_messages_conversation_idx ON public.pinned_messages (conversation_id);

CREATE OR REPLACE FUNCTION public.message_is_in_conversation(p_message_id uuid, p_conversation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.messages m WHERE m.id = p_message_id AND m.conversation_id = p_conversation_id)
    AND public.is_conversation_participant(p_conversation_id, auth.uid());
$$;
REVOKE ALL ON FUNCTION public.message_is_in_conversation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.message_is_in_conversation(uuid, uuid) TO authenticated;

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pinned_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.message_reactions, public.pinned_messages FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.message_reactions, public.pinned_messages TO authenticated;

DROP POLICY IF EXISTS message_reactions_select ON public.message_reactions;
CREATE POLICY message_reactions_select ON public.message_reactions FOR SELECT TO authenticated
  USING (public.is_conversation_participant(conversation_id, (SELECT auth.uid())));
DROP POLICY IF EXISTS message_reactions_insert ON public.message_reactions;
CREATE POLICY message_reactions_insert ON public.message_reactions FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.message_is_in_conversation(message_id, conversation_id));
DROP POLICY IF EXISTS message_reactions_delete ON public.message_reactions;
CREATE POLICY message_reactions_delete ON public.message_reactions FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS pinned_messages_select ON public.pinned_messages;
CREATE POLICY pinned_messages_select ON public.pinned_messages FOR SELECT TO authenticated
  USING (public.is_conversation_participant(conversation_id, (SELECT auth.uid())));
DROP POLICY IF EXISTS pinned_messages_insert ON public.pinned_messages;
CREATE POLICY pinned_messages_insert ON public.pinned_messages FOR INSERT TO authenticated
  WITH CHECK (pinned_by = (SELECT auth.uid()) AND public.message_is_in_conversation(message_id, conversation_id));
DROP POLICY IF EXISTS pinned_messages_delete ON public.pinned_messages;
CREATE POLICY pinned_messages_delete ON public.pinned_messages FOR DELETE TO authenticated
  USING (public.is_conversation_participant(conversation_id, (SELECT auth.uid())));

-- Opening a chat only cleared the old kind of message notification.
CREATE OR REPLACE FUNCTION public.clear_message_notifications_on_read()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.last_read_at IS DISTINCT FROM OLD.last_read_at THEN
    UPDATE public.in_app_notifications SET is_read = true
    WHERE user_id = NEW.user_id AND type IN ('message', 'new_message') AND NOT is_read
      AND payload->>'conversation_id' = NEW.conversation_id::text;
  END IF;
  RETURN NEW;
END;
$$;

-------------------------------------------------------------------------------
-- 6. Safety reports and feedback
-------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('user', 'group', 'activity', 'forum_post', 'forum_comment')),
  target_id text NOT NULL,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_community_reports_status_created ON public.community_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_reports_reporter ON public.community_reports (reporter_id);
ALTER TABLE public.community_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_reports FROM anon, authenticated;
GRANT SELECT, INSERT ON public.community_reports TO authenticated;
DROP POLICY IF EXISTS "Users can submit reports" ON public.community_reports;
CREATE POLICY "Users can submit reports" ON public.community_reports FOR INSERT TO authenticated
  WITH CHECK (reporter_id = (SELECT auth.uid()) AND status = 'pending');
DROP POLICY IF EXISTS "Users can view own submitted reports" ON public.community_reports;
CREATE POLICY "Users can view own submitted reports" ON public.community_reports FOR SELECT TO authenticated
  USING (reporter_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.sync_feedback_vote_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_feedback uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.feedback_id ELSE NEW.feedback_id END;
BEGIN
  UPDATE public.feedback SET vote_count = (SELECT count(*) FROM public.feedback_votes WHERE feedback_id = v_feedback)
  WHERE id = v_feedback;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS tr_sync_feedback_vote_count ON public.feedback_votes;
CREATE TRIGGER tr_sync_feedback_vote_count AFTER INSERT OR DELETE ON public.feedback_votes
  FOR EACH ROW EXECUTE FUNCTION public.sync_feedback_vote_count();

CREATE OR REPLACE FUNCTION public.toggle_feedback_vote(p_feedback_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user uuid := auth.uid();
  v_voted boolean;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  -- The lock also makes two quick clicks count one after the other.
  PERFORM 1 FROM public.feedback WHERE id = p_feedback_id AND is_public FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Idea not found'; END IF;

  DELETE FROM public.feedback_votes WHERE feedback_id = p_feedback_id AND user_id = v_user;
  v_voted := NOT FOUND;
  IF v_voted THEN
    INSERT INTO public.feedback_votes (feedback_id, user_id) VALUES (p_feedback_id, v_user);
  END IF;
  RETURN jsonb_build_object('voted', v_voted,
    'vote_count', (SELECT vote_count FROM public.feedback WHERE id = p_feedback_id));
END;
$$;

-- 10 XP for the first feedback of the day.
CREATE OR REPLACE FUNCTION public.grant_feedback_bonus(p_feedback_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user uuid := auth.uid();
  v_reward uuid;
BEGIN
  IF v_user IS NULL THEN RETURN jsonb_build_object('granted', false, 'reason', 'unauthenticated'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.feedback WHERE id = p_feedback_id AND user_id = v_user) THEN
    RETURN jsonb_build_object('granted', false, 'reason', 'not_found');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('feedback_bonus:' || v_user));
  IF EXISTS (SELECT 1 FROM public.feedback_rewards WHERE user_id = v_user AND granted_at >= date_trunc('day', now())) THEN
    RETURN jsonb_build_object('granted', false, 'reason', 'daily_cap_reached');
  END IF;

  INSERT INTO public.feedback_rewards (user_id, feedback_id, reward_type, reward_value)
  VALUES (v_user, p_feedback_id, 'feedback_bonus', 10) RETURNING id INTO v_reward;
  UPDATE public.profiles SET xp_points = COALESCE(xp_points, 0) + 10, updated_at = now() WHERE user_id = v_user;
  RETURN jsonb_build_object('granted', true, 'reward_type', 'feedback_bonus', 'reward_value', 10, 'reward_id', v_reward);
END;
$$;
REVOKE ALL ON FUNCTION public.toggle_feedback_vote(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.grant_feedback_bonus(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_feedback_vote(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.grant_feedback_bonus(uuid) TO authenticated;

-------------------------------------------------------------------------------
-- 7. One notification and one feed post per event
--    Each trigger removed here has a newer "tr_" trigger that reports the same event.
-------------------------------------------------------------------------------
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('messages', 'on_message_created', 'messages', 'tr_on_message_insert'),
    ('friendships', 'on_friendship_created', 'friendships', 'tr_on_friendship_change'),
    ('friendships', 'on_friendship_updated', 'friendships', 'tr_on_friendship_change'),
    ('study_history', 'feed_session_completed', 'study_history', 'trigger_emit_study_session_activity'),
    ('users_streaks', 'feed_streak_milestone', 'users_streaks', 'tr_notify_streak_change'),
    ('user_achievements', 'feed_achievement_unlocked', 'in_app_notifications', 'tr_publish_achievement'),
    ('study_group_members', 'feed_group_joined', 'study_group_members', 'tr_notify_group_membership'),
    ('study_group_members', 'on_group_member_joined', 'study_group_members', 'tr_notify_group_membership'),
    ('study_group_join_requests', 'on_join_request_created', 'study_group_join_requests', 'tr_notify_group_join_request'),
    ('group_study_sessions', 'on_group_session_status_changed', 'group_study_sessions', 'tr_notify_group_session'),
    ('in_app_notifications', 'on_group_notification_push', 'in_app_notifications', 'tr_deliver_notification_push')
  ) AS v(tbl, old_trigger, new_table, new_trigger) LOOP
    IF to_regclass('public.' || t.tbl) IS NOT NULL AND EXISTS (
      SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('public.' || t.new_table) AND tgname = t.new_trigger AND tgenabled <> 'D'
    ) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t.old_trigger, t.tbl);
    END IF;
  END LOOP;
END;
$$;

-------------------------------------------------------------------------------
-- 8. Live updates for the new tables
-------------------------------------------------------------------------------
DO $$
DECLARE
  v_table text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN RETURN; END IF;
  FOREACH v_table IN ARRAY ARRAY['study_group_invites', 'message_reactions', 'pinned_messages', 'feedback'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_table) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
