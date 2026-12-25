-- Event history: what a student did, when, and on which topic. Never question, answer or message text.
-- Written only by the triggers below. Changes no existing rows. Safe to run more than once.
-- Rollback: supabase/rollbacks/20261225220000_learning_events_rollback.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public.learning_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN (
    'session_started', 'session_paused', 'session_resumed', 'session_finished',
    'quiz_added', 'quiz_finished', 'card_added', 'card_reviewed', 'gap_noted', 'gap_resolved')),
  item_id text,          -- the session, history entry, quiz, card or gap the event is about
  subject text,
  topic text,
  minutes integer,       -- session_finished
  score integer,         -- quiz_finished
  total integer,         -- quiz_finished
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS learning_events_user_time_idx ON public.learning_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS learning_events_item_idx ON public.learning_events (item_id, event);

ALTER TABLE public.learning_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_events FROM anon, authenticated;
GRANT SELECT ON public.learning_events TO authenticated;
DROP POLICY IF EXISTS learning_events_select_own ON public.learning_events;
CREATE POLICY learning_events_select_own ON public.learning_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.record_learning_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v public.learning_events%ROWTYPE;
  v_session bigint;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'study_reward_activity' THEN
      v.user_id := NEW.user_id; v.event := 'session_started'; v.item_id := NEW.session_id; v_session := NEW.session_id;
    WHEN 'Study' THEN
      IF NEW.session_status = 'paused' AND OLD.session_status IS DISTINCT FROM 'paused' THEN v.event := 'session_paused';
      ELSIF NEW.session_status = 'active' AND OLD.session_status = 'paused' THEN v.event := 'session_resumed';
      ELSE RETURN NULL;
      END IF;
      v.user_id := NEW.user_id; v.item_id := NEW.id; v.subject := NEW."Subject"; v.topic := NEW."Topic";
    WHEN 'study_history' THEN
      v.user_id := NEW.user_id; v.event := 'session_finished'; v.item_id := NEW.id;
      v.subject := NEW.subject; v.topic := NEW.topic; v.minutes := NEW.duration_minutes;
    WHEN 'session_quizzes' THEN
      v.user_id := NEW.user_id; v.event := 'quiz_added'; v.item_id := NEW.id; v_session := NEW.session_id;
    WHEN 'session_flashcards' THEN
      v.user_id := NEW.user_id; v.event := 'card_added'; v.item_id := NEW.id; v_session := NEW.session_id;
    WHEN 'session_quiz_attempts' THEN
      v.user_id := NEW.user_id; v.event := 'quiz_finished'; v.item_id := NEW.quiz_id; v.score := NEW.score; v.total := NEW.total;
      SELECT q.session_id INTO v_session FROM public.session_quizzes q WHERE q.id = NEW.quiz_id;
    WHEN 'flashcard_reviews' THEN
      v.user_id := NEW.user_id; v.event := 'card_reviewed'; v.item_id := NEW.flashcard_id;
      SELECT c.session_id INTO v_session FROM public.session_flashcards c WHERE c.id = NEW.flashcard_id AND c.user_id = NEW.user_id;
    WHEN 'knowledge_gaps' THEN
      IF TG_OP = 'INSERT' THEN v.event := 'gap_noted';
      ELSIF NEW.status = 'resolved' AND OLD.status IS DISTINCT FROM 'resolved' THEN v.event := 'gap_resolved';
      ELSE RETURN NULL;
      END IF;
      v.user_id := NEW.student_id; v.item_id := NEW.id; v.topic := NEW.concept;
  END CASE;

  IF v_session IS NOT NULL THEN
    SELECT s."Subject", s."Topic" INTO v.subject, v.topic FROM public."Study" s WHERE s.id = v_session AND s.user_id = v.user_id;
  ELSIF v.event IN ('quiz_finished', 'card_reviewed') THEN
    -- The session row is deleted when a session is finished, so use the topic noted when the item was made.
    SELECT e.subject, e.topic INTO v.subject, v.topic FROM public.learning_events e
    WHERE e.item_id = v.item_id AND e.event IN ('quiz_added', 'card_added') AND e.user_id = v.user_id LIMIT 1;
  END IF;

  INSERT INTO public.learning_events (user_id, event, item_id, subject, topic, minutes, score, total)
  VALUES (v.user_id, v.event, v.item_id, left(v.subject, 200), left(v.topic, 300), v.minutes, v.score, v.total);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- History is never worth losing the student's own work for.
  RAISE WARNING 'learning event was not recorded for %: %', TG_TABLE_NAME, SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.record_learning_event() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['study_reward_activity', 'study_history', 'session_quizzes', 'session_flashcards', 'session_quiz_attempts', 'flashcard_reviews'] LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER record_learning_event AFTER INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.record_learning_event()', t);
  END LOOP;
END $$;
CREATE OR REPLACE TRIGGER record_learning_event AFTER UPDATE OF session_status ON public."Study"
  FOR EACH ROW EXECUTE FUNCTION public.record_learning_event();
CREATE OR REPLACE TRIGGER record_learning_event AFTER INSERT OR UPDATE OF status ON public.knowledge_gaps
  FOR EACH ROW EXECUTE FUNCTION public.record_learning_event();

-- What the app already knows, with its original dates.
INSERT INTO public.learning_events (user_id, event, item_id, subject, topic, minutes, score, total, created_at)
SELECT o.user_id, o.event, o.item_id, left(o.subject, 200), left(o.topic, 300), o.minutes, o.score, o.total, coalesce(o.created_at, now())
FROM (
  SELECT h.user_id, 'session_finished' AS event, h.id::text AS item_id, h.subject, h.topic, h.duration_minutes AS minutes, NULL::integer AS score, NULL::integer AS total, h.completed_at AS created_at FROM public.study_history h
  UNION ALL SELECT q.user_id, 'quiz_added', q.id::text, s."Subject", s."Topic", NULL, NULL, NULL, q.created_at FROM public.session_quizzes q LEFT JOIN public."Study" s ON s.id = q.session_id AND s.user_id = q.user_id
  UNION ALL SELECT c.user_id, 'card_added', c.id::text, s."Subject", s."Topic", NULL, NULL, NULL, c.created_at FROM public.session_flashcards c LEFT JOIN public."Study" s ON s.id = c.session_id AND s.user_id = c.user_id
  UNION ALL SELECT a.user_id, 'quiz_finished', a.quiz_id::text, s."Subject", s."Topic", NULL, a.score, a.total, a.created_at FROM public.session_quiz_attempts a JOIN public.session_quizzes q ON q.id = a.quiz_id LEFT JOIN public."Study" s ON s.id = q.session_id AND s.user_id = a.user_id
  UNION ALL SELECT r.user_id, 'card_reviewed', r.flashcard_id::text, s."Subject", s."Topic", NULL, NULL, NULL, r.created_at FROM public.flashcard_reviews r LEFT JOIN public.session_flashcards c ON c.id = r.flashcard_id AND c.user_id = r.user_id LEFT JOIN public."Study" s ON s.id = c.session_id AND s.user_id = r.user_id
  UNION ALL SELECT g.student_id, 'gap_noted', g.id::text, NULL, g.concept, NULL, NULL, NULL, g.created_at FROM public.knowledge_gaps g
) o
WHERE o.user_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = o.user_id)
  AND NOT EXISTS (SELECT 1 FROM public.learning_events);

COMMIT;
