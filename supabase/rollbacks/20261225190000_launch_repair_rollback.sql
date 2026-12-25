-- Rollback for migrations/20261225190000_launch_repair.sql.
-- Restores the functions, triggers, policies and permissions that were live on 2026-12-25.
-- It keeps the new tables and columns, so nothing learners made since then is lost, and it
-- keeps "ON DELETE SET NULL" on course materials: the old rule erased a learner's notes,
-- cards, quizzes and chats whenever a course was deleted.
-- The previous app version is needed with it: the current one calls the functions dropped here.
-- A copy of every public table from before the repair is in the schema backup_20261225.

BEGIN;

DROP TRIGGER IF EXISTS tr_sync_profile_level ON public.profiles;
DROP TRIGGER IF EXISTS tr_sync_feedback_vote_count ON public.feedback_votes;
DROP FUNCTION IF EXISTS public.sync_profile_level();
DROP FUNCTION IF EXISTS public.sync_feedback_vote_count();
DROP FUNCTION IF EXISTS public.complete_study_session_v2(bigint, jsonb);
DROP FUNCTION IF EXISTS public.track_study_reward_activity(bigint, boolean);
DROP FUNCTION IF EXISTS public.purchase_streak_freeze();
DROP FUNCTION IF EXISTS public.get_user_streak_timezone();
DROP FUNCTION IF EXISTS public.toggle_feedback_vote(uuid);
DROP FUNCTION IF EXISTS public.grant_feedback_bonus(uuid);
DROP FUNCTION IF EXISTS public.get_my_group_invites();
DROP FUNCTION IF EXISTS public.respond_to_group_invite(uuid, boolean);

DROP POLICY IF EXISTS messages_update_own ON public.messages;
GRANT UPDATE ON public.messages TO anon, authenticated;
DROP POLICY IF EXISTS "Users read their study history" ON public.study_history;
DROP POLICY IF EXISTS "Users delete their study history" ON public.study_history;
GRANT EXECUTE ON FUNCTION public.check_stale_streak(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_study_activity(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_user_streak(uuid, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_study_session(bigint, integer, integer, jsonb, text, integer) TO authenticated;

CREATE POLICY "Users manage their study history" ON public.study_history FOR ALL TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

CREATE OR REPLACE FUNCTION public.clear_message_notifications_on_read()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.last_read_at is distinct from old.last_read_at then
    update public.in_app_notifications
       set is_read = true
     where user_id = new.user_id
       and type = 'new_message'
       and is_read = false
       and payload->>'conversation_id' = new.conversation_id::text;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.update_daily_session_tracking()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  user_tz text;
begin
  select coalesce(timezone, 'UTC') into user_tz
  from public.profiles
  where user_id = new.user_id;

  if user_tz is null then
    user_tz := 'UTC';
  end if;

  insert into public.daily_session_tracking (user_id, activity_date, sessions_completed, total_study_hours)
  values (
    new.user_id,
    (now() at time zone user_tz)::date,
    1,
    0.5
  )
  on conflict (user_id, activity_date)
  do update set
    sessions_completed = daily_session_tracking.sessions_completed + 1,
    total_study_hours = daily_session_tracking.total_study_hours + 0.5,
    updated_at = now();

  return new;
end;
$function$
;

DROP TRIGGER IF EXISTS feed_achievement_unlocked ON user_achievements;
CREATE TRIGGER feed_achievement_unlocked AFTER INSERT ON public.user_achievements FOR EACH ROW EXECUTE FUNCTION emit_activity_event();
DROP TRIGGER IF EXISTS feed_group_joined ON study_group_members;
CREATE TRIGGER feed_group_joined AFTER INSERT OR UPDATE OF status ON public.study_group_members FOR EACH ROW EXECUTE FUNCTION emit_activity_event();
DROP TRIGGER IF EXISTS feed_level_up ON profiles;
CREATE TRIGGER feed_level_up AFTER UPDATE ON public.profiles FOR EACH ROW WHEN ((new.level > old.level)) EXECUTE FUNCTION emit_activity_event();
DROP TRIGGER IF EXISTS feed_session_completed ON study_history;
CREATE TRIGGER feed_session_completed AFTER INSERT ON public.study_history FOR EACH ROW EXECUTE FUNCTION emit_activity_event();
DROP TRIGGER IF EXISTS feed_streak_milestone ON users_streaks;
CREATE TRIGGER feed_streak_milestone AFTER INSERT OR UPDATE OF current_streak ON public.users_streaks FOR EACH ROW EXECUTE FUNCTION emit_activity_event();
DROP TRIGGER IF EXISTS on_friendship_created ON friendships;
CREATE TRIGGER on_friendship_created AFTER INSERT ON public.friendships FOR EACH ROW EXECUTE FUNCTION notify_friend_request();
DROP TRIGGER IF EXISTS on_friendship_updated ON friendships;
CREATE TRIGGER on_friendship_updated AFTER UPDATE ON public.friendships FOR EACH ROW EXECUTE FUNCTION notify_friend_request_accepted();
DROP TRIGGER IF EXISTS on_group_member_joined ON study_group_members;
CREATE TRIGGER on_group_member_joined AFTER INSERT ON public.study_group_members FOR EACH ROW EXECUTE FUNCTION notify_group_member_joined();
DROP TRIGGER IF EXISTS on_group_notification_push ON in_app_notifications;
CREATE TRIGGER on_group_notification_push AFTER INSERT ON public.in_app_notifications FOR EACH ROW WHEN ((new.type = ANY (ARRAY['group_join_request'::text, 'group_join_approved'::text, 'group_join_declined'::text]))) EXECUTE FUNCTION push_group_notification();
DROP TRIGGER IF EXISTS on_group_session_status_changed ON group_study_sessions;
CREATE TRIGGER on_group_session_status_changed AFTER UPDATE OF status ON public.group_study_sessions FOR EACH ROW EXECUTE FUNCTION notify_group_session_status();
DROP TRIGGER IF EXISTS on_join_request_created ON study_group_join_requests;
CREATE TRIGGER on_join_request_created AFTER INSERT ON public.study_group_join_requests FOR EACH ROW EXECUTE FUNCTION notify_group_join_request();
DROP TRIGGER IF EXISTS on_message_created ON messages;
CREATE TRIGGER on_message_created AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION notify_new_message();

NOTIFY pgrst, 'reload schema';

COMMIT;
