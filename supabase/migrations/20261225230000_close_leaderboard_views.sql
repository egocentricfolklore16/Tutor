-- Students could read every learner's ranking through these views, and the app never queries them.
-- get_public_profile still reads leaderboard_global: it is SECURITY DEFINER, so it is unaffected.
REVOKE ALL ON public.leaderboard_global, public.leaderboard_weekly FROM PUBLIC, anon, authenticated;
