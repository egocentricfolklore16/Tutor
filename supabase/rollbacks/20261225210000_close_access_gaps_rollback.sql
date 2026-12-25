-- Rollback for migrations/20261225210000_close_access_gaps.sql. This reopens the gaps it closed.
BEGIN;
ALTER VIEW public.friends_normalized RESET (security_invoker);
DROP POLICY IF EXISTS "Users can insert their own daily session tracking" ON public.daily_session_tracking;
CREATE POLICY "Users can insert their own daily session tracking" ON public.daily_session_tracking
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can update their own daily session tracking" ON public.daily_session_tracking;
CREATE POLICY "Users can update their own daily session tracking" ON public.daily_session_tracking
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS streak_slipping_select_own ON public.streak_slipping;
DROP POLICY IF EXISTS streak_slipping_insert_own ON public.streak_slipping;
DROP POLICY IF EXISTS streak_slipping_update_own ON public.streak_slipping;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.set_socratic_strictness(public.socratic_strictness) TO anon;
COMMIT;
