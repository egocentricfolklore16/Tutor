-- Rollback for migrations/20261225220000_learning_events.sql.
-- WARNING: this deletes the event history. Export public.learning_events first if it is worth keeping.
BEGIN;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['study_reward_activity', 'Study', 'study_history', 'session_quizzes', 'session_flashcards', 'session_quiz_attempts', 'flashcard_reviews', 'knowledge_gaps'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS record_learning_event ON public.%I', t);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS public.record_learning_event();
DROP TABLE IF EXISTS public.learning_events;
COMMIT;
