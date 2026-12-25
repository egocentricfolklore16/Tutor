-- Spaced repetition: one schedule per flashcard. A card without a row here is "new".
BEGIN;

-- flashcard_id copies the type of session_flashcards.id, which is created outside these migrations.
DO $$
DECLARE
  v_id_type text;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
  INTO v_id_type
  FROM pg_attribute a
  WHERE a.attrelid = 'public.session_flashcards'::regclass
    AND a.attname = 'id'
    AND NOT a.attisdropped;

  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS public.flashcard_schedules (
       flashcard_id %s PRIMARY KEY REFERENCES public.session_flashcards(id) ON DELETE CASCADE,
       user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
       interval_days integer NOT NULL DEFAULT 0 CHECK (interval_days BETWEEN 0 AND 365),
       ease numeric(4,2) NOT NULL DEFAULT 2.5 CHECK (ease BETWEEN 1.3 AND 3.5),
       repetitions integer NOT NULL DEFAULT 0 CHECK (repetitions >= 0),
       lapses integer NOT NULL DEFAULT 0 CHECK (lapses >= 0),
       due_at timestamptz NOT NULL DEFAULT now(),
       last_reviewed_at timestamptz NOT NULL DEFAULT now(),
       created_at timestamptz NOT NULL DEFAULT now()
     )',
    v_id_type
  );
END;
$$;

CREATE INDEX IF NOT EXISTS idx_flashcard_schedules_user_due
  ON public.flashcard_schedules (user_id, due_at);

ALTER TABLE public.flashcard_schedules ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.flashcard_schedules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.flashcard_schedules TO authenticated;

DROP POLICY IF EXISTS "Users manage schedules for their flashcards" ON public.flashcard_schedules;
CREATE POLICY "Users manage schedules for their flashcards"
  ON public.flashcard_schedules
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.session_flashcards f
      WHERE f.id = flashcard_id AND f.user_id = (SELECT auth.uid())
    )
  );

COMMIT;
