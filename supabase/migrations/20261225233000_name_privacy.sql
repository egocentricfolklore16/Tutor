-- Students see another student's full name only after a friend request is accepted.
-- Everyone else gets a public handle: the chosen username, or learner_xxxx when there is no username
-- or it merely repeats the real name (sign-up used to save one name as both).
-- No rows are changed. Functions that already read community_profiles follow the rule through the view.
BEGIN;

CREATE FUNCTION public.public_handle(p_user_id uuid, p_username text, p_full_name text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $$
  SELECT CASE
    WHEN NULLIF(trim(p_username), '') IS NULL
      OR regexp_replace(lower(p_username), '[^[:alnum:]]', '', 'g') = regexp_replace(lower(COALESCE(p_full_name, '')), '[^[:alnum:]]', '', 'g')
    THEN 'learner_' || left(md5(p_user_id::text), 4)
    ELSE trim(p_username)
  END
$$;

CREATE OR REPLACE VIEW public.community_profiles AS
 SELECT p.user_id,
    public.public_handle(p.user_id, p.username, p.full_name) AS username,
    CASE WHEN p.user_id = auth.uid() OR EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE f.status = 'accepted'
        AND ((f.requester_id = auth.uid() AND f.addressee_id = p.user_id)
          OR (f.addressee_id = auth.uid() AND f.requester_id = p.user_id))
    ) THEN p.full_name END AS full_name,
    p.user_img, p.xp_points, p.level
   FROM public.profiles p;

-- For notifications, where the viewer is the person being notified and not the one signed in.
CREATE FUNCTION public.display_name_for(p_user_id uuid, p_viewer_id uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(
    (SELECT NULLIF(trim(p.full_name), '') FROM public.profiles p
      WHERE p.user_id = p_user_id AND EXISTS (
        SELECT 1 FROM public.friends_normalized f WHERE f.user_id = p_viewer_id AND f.friend_id = p_user_id)),
    public.display_name(p_user_id))
$$;

REVOKE ALL ON FUNCTION public.public_handle(uuid, text, text), public.display_name_for(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_handle(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.display_name_for(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.display_name(p_user_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(
    (SELECT public.public_handle(user_id, username, full_name) FROM public.profiles WHERE user_id = p_user_id),
    'Someone'
  );
$function$;

CREATE OR REPLACE FUNCTION public.find_peer_matches(p_mode text DEFAULT 'tutor'::text, p_subject text DEFAULT NULL::text, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  mp public.profiles%rowtype;
  v_subject text := nullif(btrim(p_subject), '');
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_result jsonb;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_mode not in ('tutor', 'partner') then raise exception 'Invalid mode.'; end if;

  select * into mp from public.profiles where user_id = me;

  if p_mode = 'tutor' then
    with cand as (
      select t.user_id, public.public_handle(pr.user_id, pr.username, pr.full_name) as username,
             (select cp.full_name from public.community_profiles cp where cp.user_id = pr.user_id) as full_name, pr.user_img,
             coalesce(pr.level, 1) as lvl, t.headline, t.about, t.subjects_offered,
             pr.last_seen_at,
             (select count(*) from unnest(t.subjects_offered) s
               where exists (select 1 from unnest(coalesce(mp.knowledge_gaps, '{}')) g
                              where btrim(g) <> ''
                                and (lower(s) = lower(g) or position(lower(g) in lower(s)) > 0 or position(lower(s) in lower(g)) > 0))) as gap_hits,
             (select count(*) from unnest(t.subjects_offered) s
               where exists (select 1 from unnest(coalesce(mp.subjects, '{}')) m where lower(s) = lower(m))) as subj_hits,
             (select count(*) from unnest(coalesce(pr.study_days, '{}')) d
               where d = any(coalesce(mp.study_days, '{}'))) as day_hits,
             (select avg(r.rating)::numeric(3,2) from public.match_requests r
               where r.tutor_id = t.user_id and r.status = 'completed' and r.rating is not null) as rating_avg,
             (select count(*) from public.match_requests r
               where r.tutor_id = t.user_id and r.status = 'completed' and r.rating is not null) as rating_count,
             (select count(*) from public.match_requests r
               where r.tutor_id = t.user_id and r.status = 'completed') as helped,
             (select count(*) from public.forum_answers a
               where a.author_id = t.user_id and a.is_accepted) as accepted
      from public.peer_tutor_profiles t
      join public.profiles pr on pr.user_id = t.user_id
      where t.is_available
        and t.user_id <> me
        and (v_subject is null or exists (select 1 from unnest(t.subjects_offered) s where lower(s) = lower(v_subject)))
        and not exists (select 1 from public.friendships f
                         where f.status = 'blocked'
                           and ((f.requester_id = me and f.addressee_id = t.user_id)
                             or (f.requester_id = t.user_id and f.addressee_id = me)))
    ),
    scored as (
      select c.*,
             (case when v_subject is not null then 40 else 0 end
              + least(c.gap_hits * 15, 45)
              + least(c.subj_hits * 8, 24)
              + case when c.rating_count > 0 then (c.rating_avg / 5.0) * 20 else 8 end
              + least(c.lvl, 20) * 0.5
              + least(c.day_hits * 2, 14)
              + case when c.last_seen_at > now() - interval '7 days' then 5 else 0 end)::numeric(6,1) as score
      from cand c
    ),
    top as (
      select * from scored order by score desc, lvl desc limit v_limit
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'user_id', s.user_id, 'username', s.username, 'full_name', s.full_name, 'user_img', s.user_img,
             'level', s.lvl, 'headline', s.headline, 'about', s.about,
             'subjects_offered', to_jsonb(s.subjects_offered),
             'rating_avg', s.rating_avg, 'rating_count', s.rating_count,
             'sessions_helped', s.helped, 'accepted_answers', s.accepted,
             'score', s.score, 'match_percent', least(100, round(s.score))::int,
             'reasons', to_jsonb(array_remove(array[
                case when v_subject is not null then 'Teaches ' || v_subject end,
                case when s.gap_hits > 0 then 'Covers ' || s.gap_hits || ' of your weak areas' end,
                case when s.subj_hits > 0 then 'Shares ' || s.subj_hits || ' of your subjects' end,
                case when s.rating_count > 0 then 'Rated ' || s.rating_avg || ' by ' || s.rating_count || ' learners' end,
                case when s.accepted > 0 then s.accepted || ' accepted forum answers' end,
                case when s.day_hits > 0 then 'Studies on the same days as you' end
             ], null)),
             'relationship', coalesce((select case when f.status = 'accepted' then 'friends' else 'pending' end
                                         from public.friendships f
                                        where f.status in ('accepted', 'pending')
                                          and ((f.requester_id = me and f.addressee_id = s.user_id)
                                            or (f.requester_id = s.user_id and f.addressee_id = me))
                                        limit 1), 'none'),
             'open_request', exists (select 1 from public.match_requests r
                                      where r.requester_id = me and r.tutor_id = s.user_id
                                        and r.status in ('pending', 'accepted'))
           ) order by s.score desc, s.lvl desc), '[]'::jsonb)
      into v_result
    from top s;

  else
    with cand as (
      select pr.user_id, public.public_handle(pr.user_id, pr.username, pr.full_name) as username,
             (select cp.full_name from public.community_profiles cp where cp.user_id = pr.user_id) as full_name, pr.user_img, coalesce(pr.level, 1) as lvl,
             pr.subjects, pr.preferred_time, pr.last_seen_at,
             (select count(*) from unnest(coalesce(pr.subjects, '{}')) s
               where exists (select 1 from unnest(coalesce(mp.subjects, '{}')) m where lower(s) = lower(m))) as subj_hits,
             (select coalesce(jsonb_agg(s), '[]'::jsonb) from unnest(coalesce(pr.subjects, '{}')) s
               where exists (select 1 from unnest(coalesce(mp.subjects, '{}')) m where lower(s) = lower(m))) as shared_subjects,
             (select count(*) from unnest(coalesce(pr.study_days, '{}')) d
               where d = any(coalesce(mp.study_days, '{}'))) as day_hits,
             (pr.preferred_time is not null and pr.preferred_time = mp.preferred_time) as same_time,
             (pr.education_level is not null and pr.education_level = mp.education_level) as same_level,
             (pr.curriculum_standard is not null and pr.curriculum_standard = mp.curriculum_standard
               and pr.curriculum_standard <> 'None/General') as same_curriculum
      from public.profiles pr
      where pr.user_id <> me
        and coalesce(pr.onboarding_completed, false)
        and coalesce(pr.collaboration_interest, '') <> 'Just me for now'
        and (v_subject is null or exists (select 1 from unnest(coalesce(pr.subjects, '{}')) s where lower(s) = lower(v_subject)))
        and not exists (select 1 from public.friendships f
                         where f.status in ('accepted', 'pending', 'blocked')
                           and ((f.requester_id = me and f.addressee_id = pr.user_id)
                             or (f.requester_id = pr.user_id and f.addressee_id = me)))
    ),
    scored as (
      select c.*,
             (least(c.subj_hits * 20, 60)
              + least(c.day_hits * 3, 15)
              + case when c.same_time then 10 else 0 end
              + case when c.same_level then 10 else 0 end
              + case when c.same_curriculum then 5 else 0 end
              + case when c.last_seen_at > now() - interval '7 days' then 5 else 0 end)::numeric(6,1) as score
      from cand c
    ),
    top as (
      select * from scored order by score desc, lvl desc limit v_limit
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'user_id', s.user_id, 'username', s.username, 'full_name', s.full_name, 'user_img', s.user_img,
             'level', s.lvl, 'subjects', to_jsonb(coalesce(s.subjects, '{}')),
             'shared_subjects', s.shared_subjects,
             'score', s.score, 'match_percent', least(100, round(s.score))::int,
             'reasons', to_jsonb(array_remove(array[
                case when s.subj_hits > 0 then 'Studies ' || s.subj_hits || ' of the same subjects' end,
                case when s.day_hits > 0 then 'Studies on ' || s.day_hits || ' of the same days' end,
                case when s.same_time then 'Prefers studying at the same time of day' end,
                case when s.same_level then 'Same education level' end,
                case when s.same_curriculum then 'Same curriculum' end
             ], null)),
             'relationship', 'none'
           ) order by s.score desc, s.lvl desc), '[]'::jsonb)
      into v_result
    from top s;
  end if;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_friend_suggestions(p_limit integer DEFAULT 6)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    SELECT p.user_id, public.public_handle(p.user_id, p.username, p.full_name) AS username, NULL::text AS full_name, to_jsonb(p)->>'user_img' AS user_img, public.xp_level(p.xp_points) AS level,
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
$function$;

CREATE OR REPLACE FUNCTION public.get_group_overview(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  FROM public.study_group_members m LEFT JOIN public.community_profiles p ON p.user_id = m.user_id
  WHERE m.group_id = p_group_id;

  SELECT jsonb_agg(to_jsonb(r) ORDER BY r.xp_points DESC) INTO v_rankings FROM (
    SELECT m.user_id, p.full_name, p.username, to_jsonb(p)->>'user_img' AS user_img, COALESCE(p.xp_points, 0) AS xp_points
    FROM public.study_group_members m JOIN public.community_profiles p ON p.user_id = m.user_id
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
    FROM public.study_group_join_requests r LEFT JOIN public.community_profiles p ON p.user_id = r.user_id
    WHERE r.group_id = p_group_id AND r.status = 'pending';
  END IF;

  RETURN jsonb_build_object('success', true, 'is_member', true, 'my_role', v_role, 'group', v_summary,
    'conversation_id', (SELECT id FROM public.conversations WHERE study_group_id = p_group_id ORDER BY created_at LIMIT 1),
    'members', COALESCE(v_members, '[]'::jsonb), 'rankings', COALESCE(v_rankings, '[]'::jsonb),
    'sessions', COALESCE(v_sessions, '[]'::jsonb), 'pending_requests', v_requests);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_group_invites()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', i.id, 'group_id', i.group_id, 'created_at', i.created_at,
    'group', jsonb_build_object('id', g.id, 'name', g.name, 'subject', g.subject),
    'inviter', jsonb_build_object('user_id', p.user_id, 'username', p.username, 'full_name', p.full_name)
  ) ORDER BY i.created_at DESC), '[]'::jsonb)
  FROM public.study_group_invites i
  JOIN public.study_groups g ON g.id = i.group_id
  LEFT JOIN public.community_profiles p ON p.user_id = i.inviter_id
  WHERE i.invitee_id = auth.uid() AND i.status = 'pending';
$function$;

CREATE OR REPLACE FUNCTION public.get_public_profile(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  p public.profiles%rowtype;
  s public.users_streaks%rowtype;
  v_sessions int := 0;
  v_minutes int := 0;
  v_friends int := 0;
  v_groups int := 0;
  v_mutual int := 0;
  v_rank bigint;
  v_rel text;
  v_fid uuid;
  v_longest int;
  v_help jsonb;
begin
  if me is null then
    raise exception 'not authenticated';
  end if;

  select * into p from public.profiles where user_id = p_user_id;
  if not found then
    return null;
  end if;

  select * into s from public.users_streaks where user_id = p_user_id;
  v_longest := greatest(coalesce(s.longest_streak, 0), coalesce(s.current_streak, 0));

  select count(*), coalesce(sum(duration_minutes), 0)
    into v_sessions, v_minutes
  from public.study_history
  where user_id = p_user_id and status = 'completed';

  select count(*) into v_friends from public.friends_normalized where user_id = p_user_id;
  select count(*) into v_groups from public.study_group_members where user_id = p_user_id;

  select count(*) into v_mutual
  from public.friends_normalized a
  join public.friends_normalized b on a.friend_id = b.friend_id
  where a.user_id = me and b.user_id = p_user_id;

  select rank into v_rank from public.leaderboard_global where user_id = p_user_id;

  select f.id,
         case
           when f.status = 'accepted' then 'friends'
           when f.status = 'pending' and f.requester_id = me then 'pending_sent'
           else 'pending_received'
         end
    into v_fid, v_rel
  from public.friendships f
  where f.status in ('pending', 'accepted')
    and ((f.requester_id = me and f.addressee_id = p_user_id)
      or (f.requester_id = p_user_id and f.addressee_id = me))
  limit 1;

  v_rel := coalesce(v_rel, 'none');
  if me = p_user_id then
    v_rel := 'self';
  end if;

  select jsonb_build_object(
           'is_available', t.is_available,
           'subjects_offered', to_jsonb(t.subjects_offered),
           'headline', t.headline,
           'about', t.about,
           'rating_avg', (select avg(r.rating)::numeric(3,2) from public.match_requests r
                           where r.tutor_id = t.user_id and r.status = 'completed' and r.rating is not null),
           'rating_count', (select count(*) from public.match_requests r
                             where r.tutor_id = t.user_id and r.status = 'completed' and r.rating is not null),
           'sessions_helped', (select count(*) from public.match_requests r
                                where r.tutor_id = t.user_id and r.status = 'completed'))
    into v_help
  from public.peer_tutor_profiles t
  where t.user_id = p_user_id and (t.is_available or me = p_user_id);

  return jsonb_build_object(
    'user_id', p.user_id,
    'username', public.public_handle(p.user_id, p.username, p.full_name),
    'full_name', (select cp.full_name from public.community_profiles cp where cp.user_id = p.user_id),
    'user_img', p.user_img,
    'level', coalesce(p.level, 1),
    'xp_points', coalesce(p.xp_points, 0),
    'subjects', coalesce(to_jsonb(p.subjects), '[]'::jsonb),
    'member_since', p.created_at,
    'last_seen_at', case when v_rel in ('friends', 'self') then p.last_seen_at else null end,
    'global_rank', v_rank,
    'stats', jsonb_build_object(
      'current_streak', coalesce(s.current_streak, 0),
      'longest_streak', v_longest,
      'sessions_completed', v_sessions,
      'study_minutes', v_minutes,
      'friends', v_friends,
      'groups', v_groups,
      'mutual_friends', case when me = p_user_id then 0 else v_mutual end,
      'forum_posts', public.user_metric(p_user_id, 'forum_posts'),
      'forum_answers', public.user_metric(p_user_id, 'answers'),
      'accepted_answers', public.user_metric(p_user_id, 'accepted_answers'),
      'room_minutes', public.user_metric(p_user_id, 'room_minutes')
    ),
    'relationship', jsonb_build_object('status', v_rel, 'friendship_id', v_fid),
    'tutor', v_help,
    'badges', public.get_achievements(p_user_id)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_message_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_type text;
  v_group text;
  v_sender text;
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
    v_sender := public.display_name_for(NEW.sender_id, v_user);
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
$function$;

CREATE OR REPLACE FUNCTION public.prepare_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  FROM public.notification_content(NEW.type, public.display_name_for(NEW.actor_id, NEW.user_id), NEW.payload);
  IF FOUND THEN
    NEW.title := COALESCE(NEW.title, v_content.title);
    NEW.body := COALESCE(NEW.body, v_content.body);
    IF NOT NEW.payload ? 'url' THEN
      NEW.payload := NEW.payload || jsonb_build_object('url', v_content.url);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  next_full_name text;
begin
  next_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'userName'), ''),
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    nullif(split_part(new.email, '@', 1), ''),
    'Learner'
  );

  insert into public.profiles (user_id, full_name)
  values (new.id, next_full_name)
  on conflict (user_id) do nothing;

  insert into public.subscriptions (user_id, plan_id, status, current_period_start)
  values (new.id, 'free', 'active', now())
  on conflict (user_id) do nothing;

  return new;
end;
$function$;

COMMIT;
