-- Close access gaps found in the December 2026 audit. Deletes no rows. Safe to run more than once.
-- Rollback: supabase/rollbacks/20261225210000_close_access_gaps_rollback.sql

BEGIN;

-- 1. This view showed every signed-in person who is friends with whom. It now follows the rules on
--    the friendships table, so each person sees only their own.
ALTER VIEW public.friends_normalized SET (security_invoker = true);

-- 2. Study totals are written by the server when a session is finished. People could also write
--    their own, which count towards achievements.
DROP POLICY IF EXISTS "Users can insert their own daily session tracking" ON public.daily_session_tracking;
DROP POLICY IF EXISTS "Users can update their own daily session tracking" ON public.daily_session_tracking;

-- 3. The app records missed days here, but the table had no rules, so every read and write failed.
DROP POLICY IF EXISTS streak_slipping_select_own ON public.streak_slipping;
CREATE POLICY streak_slipping_select_own ON public.streak_slipping FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS streak_slipping_insert_own ON public.streak_slipping;
CREATE POLICY streak_slipping_insert_own ON public.streak_slipping FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS streak_slipping_update_own ON public.streak_slipping;
CREATE POLICY streak_slipping_update_own ON public.streak_slipping FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- 4. These only make sense for someone who is signed in.
REVOKE EXECUTE ON FUNCTION public.get_or_create_direct_conversation(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_socratic_strictness(public.socratic_strictness) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_socratic_strictness(public.socratic_strictness) TO authenticated;

COMMIT;
