-- Proposed forward-only hardening based on the operator-reported live lockdown.
-- Reconcile all referenced tables and function signatures before applying.
-- Study rewards require ten minutes of server-measured active time per session,
-- with a daily limit of 200 XP and 20 gems. This migration is not a rollback.

BEGIN;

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

  IF NOT FOUND OR v_activity.active_seconds < 600 THEN
    RAISE EXCEPTION 'Study for at least 10 tracked minutes before completing this session';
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

COMMIT;
