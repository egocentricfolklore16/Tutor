-- Rollback for migrations/20261225230000_close_leaderboard_views.sql: restores the previous read access.
GRANT SELECT ON public.leaderboard_global, public.leaderboard_weekly TO authenticated;
