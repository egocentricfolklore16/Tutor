import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CircleAlert,
  HelpCircle,
  Loader2,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import supabase, { getSignedInUser } from "../../../lib/supabase";
import { useAITutor } from "../../../app/AITutorContext";
import { gamificationService } from "../../../features/gamification";
import { useRealtimeTables } from "../../../lib/realtime/index.js";
import { syncAndCheckAchievements } from "../../../lib/achievementSync.js";
import QuizModal from "../QuizModal.jsx";
import { gradeQuiz, normalizeQuizzes } from "../../../lib/quizQuestions.js";
import { clearQuizDraft, readQuizDraft, saveQuizDraft } from "../../../lib/quizDrafts.js";

function PracticeQuestions({ theme, studyId, userId, topic, onTimelineEvent, requestedQuizId, onQuizOpened }) {
  const { setQuizInProgress, sendTutorEvent, askInPanel } = useAITutor();
  const [quizzes, setQuizzes] = useState([]);
  const [quizAttemptsMap, setQuizAttemptsMap] = useState({});
  const [reviewingQuizMap, setReviewingQuizMap] = useState({});
  const [activeQuizId, setActiveQuizId] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [lastCompleted, setLastCompleted] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");
  const requestedLookupRef = useRef(null);

  const loadQuizzes = useCallback(async () => {
    if (!studyId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      let activeUserId = userId;
      if (!activeUserId) {
        const { data: { user }, error: authError } = await getSignedInUser();
        if (authError) throw authError;
        activeUserId = user?.id;
      }

      const { data: quizData, error: quizError } = await supabase
        .from("session_quizzes")
        .select(`
          id, session_id, user_id, title, source, created_at,
          questions:session_quiz_questions(id, quiz_id, position, question, options, correct_index, explanation)
        `)
        .eq("session_id", studyId)
        .order("created_at", { ascending: false });
      if (quizError) throw quizError;

      const { quizzes: quizList, skipped } = normalizeQuizzes(quizData);
      if (skipped) {
        setError(`${skipped === 1 ? "One quiz" : `${skipped} quizzes`} can't be opened because a question is incomplete. Ask your tutor for a new one.`);
      }
      setQuizzes(quizList);

      if (quizList.length > 0 && activeUserId) {
        const { data: attemptsData, error: attemptsError } = await supabase
          .from("session_quiz_attempts")
          .select("id, quiz_id, score, total, answers, created_at")
          .in("quiz_id", quizList.map((quiz) => quiz.id))
          .eq("user_id", activeUserId)
          .order("created_at", { ascending: false });
        if (attemptsError) throw attemptsError;

        const attemptsByQuiz = {};
        (attemptsData || []).forEach((attempt) => {
          if (!attemptsByQuiz[attempt.quiz_id]) attemptsByQuiz[attempt.quiz_id] = [];
          attemptsByQuiz[attempt.quiz_id].push(attempt);
        });
        setQuizAttemptsMap(attemptsByQuiz);
      } else {
        setQuizAttemptsMap({});
      }
    } catch (err) {
      setError(err.message || "Failed to load quizzes.");
    } finally {
      setIsLoading(false);
    }
  }, [studyId, userId]);

  useEffect(() => {
    loadQuizzes();
  }, [loadQuizzes]);

  useRealtimeTables({
    subscriptions: studyId
      ? [
          { table: "session_quizzes", filter: `session_id=eq.${studyId}` },
          ...(userId
            ? [{ table: "session_quiz_questions", filter: `user_id=eq.${userId}` }]
            : []),
        ]
      : [],
    enabled: Boolean(studyId),
    onChange: loadQuizzes,
    onReconnect: loadQuizzes,
    onRecover: loadQuizzes,
  });

  const totalQuestions = useMemo(
    () => quizzes.reduce((total, quiz) => total + (quiz.questions?.length || 0), 0),
    [quizzes]
  );
  const activeQuiz = quizzes.find((quiz) => String(quiz.id) === String(activeQuizId));

  const startQuiz = useCallback((quizId) => {
    const quiz = quizzes.find((item) => String(item.id) === String(quizId));
    if (!quiz?.questions?.length) {
      setError("This quiz does not have any questions yet.");
      return;
    }
    setError("");
    setResult(null);
    setActiveQuizId(quiz.id);
    setAnswers(readQuizDraft(userId, quiz));
    setLastCompleted(null);
    setQuizInProgress({
      quiz_id: quiz.id,
      title: quiz.title,
      question_number: 1,
      total: quiz.questions.length,
    });
  }, [quizzes, setQuizInProgress, userId]);

  useEffect(() => {
    if (!requestedQuizId || isLoading) return;
    const requestedQuiz = quizzes.find((quiz) => String(quiz.id) === String(requestedQuizId));
    if (requestedQuiz) {
      startQuiz(requestedQuiz.id);
      requestedLookupRef.current = null;
      onQuizOpened?.();
      return;
    }
    if (requestedLookupRef.current !== String(requestedQuizId)) {
      requestedLookupRef.current = String(requestedQuizId);
      loadQuizzes();
    } else {
      setError("That practice set could not be found in this course. Refresh your library and try again.");
    }
  }, [requestedQuizId, quizzes, isLoading, startQuiz, onQuizOpened, loadQuizzes]);

  const closeQuiz = useCallback(() => {
    setActiveQuizId(null);
    setResult(null);
    setQuizInProgress(null);
  }, [setQuizInProgress]);

  const selectAnswer = useCallback((questionId, selectedIndex) => {
    setAnswers((current) => {
      const next = { ...current, [questionId]: selectedIndex };
      saveQuizDraft(userId, activeQuizId, next);
      return next;
    });
  }, [userId, activeQuizId]);

  const finishQuiz = async () => {
    if (!activeQuiz || savingId) return;
    setSavingId(activeQuiz.id);
    setError("");
    try {
      let activeUserId = userId;
      if (!activeUserId) {
        const { data: { user }, error: authError } = await getSignedInUser();
        if (authError) throw authError;
        activeUserId = user?.id;
      }
      if (!activeUserId) throw new Error("Your sign-in session expired. Please sign in again.");

      const { answers: attemptAnswers, score } = gradeQuiz(activeQuiz.questions, answers);
      const { data: attempt, error: attemptError } = await supabase
        .from("session_quiz_attempts")
        .insert({
          quiz_id: activeQuiz.id,
          user_id: activeUserId,
          score,
          total: activeQuiz.questions.length,
          answers: attemptAnswers,
        })
        .select()
        .single();
      if (attemptError) throw attemptError;
      clearQuizDraft(userId, activeQuiz.id);

      setQuizAttemptsMap((previous) => ({
        ...previous,
        [activeQuiz.id]: [attempt, ...(previous[activeQuiz.id] || [])],
      }));
      setLastCompleted({ quizId: activeQuiz.id, score, total: activeQuiz.questions.length });
      setResult({ quiz: activeQuiz, answers: { ...answers }, score, total: activeQuiz.questions.length });
      setActiveQuizId(null);
      setQuizInProgress(null);

      // Trigger achievement sync after quiz attempt saved
      syncAndCheckAchievements({ quiet: false });
      if (onTimelineEvent) {
        onTimelineEvent({
          id: crypto.randomUUID(),
          type: "quiz",
          refId: String(activeQuiz.id),
          title: `Quiz completed: ${activeQuiz.title} (${score}/${activeQuiz.questions.length})`,
          timestamp: new Date().toISOString(),
        });
      }
      sendTutorEvent("quiz_finished", {
        quiz_id: activeQuiz.id,
        score,
        total: activeQuiz.questions.length,
      });

      // Trigger quest auto-claim check
      gamificationService.checkAndClaimQuests();
    } catch (err) {
      setError(`Unable to save your quiz result: ${err.message}`);
    } finally {
      setSavingId(null);
    }
  };

  const tryAgain = () => {
    const quizId = result?.quiz.id;
    setResult(null);
    if (quizId) startQuiz(quizId);
  };

  const askTutorToCreateQuiz = () => {
    askInPanel(`Make me a 5-question ${topic ? `quiz on ${topic}` : "quiz"} using my study materials.`);
  };

  const attemptsCount = Object.values(quizAttemptsMap).reduce((count, attempts) => count + attempts.length, 0);

  return (
    <>
      <div className="mb-8 space-y-6">
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-[#18211f]">
          <div className="bg-gradient-to-br from-violet-700 via-indigo-700 to-slate-900 px-6 py-7 text-white dark:from-violet-800 dark:via-indigo-900 dark:to-slate-950 sm:px-8">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-violet-200 dark:text-violet-200">Quizicle · Active recall</p>
                <h2 className="text-2xl font-black tracking-tight sm:text-3xl">Practice what you&apos;ve learned</h2>
                <p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100 dark:text-indigo-100">
                  Work through a complete quiz, then review each answer and explanation.
                </p>
              </div>
              <div className="flex gap-3">
                <div className="rounded-2xl bg-white/10 px-4 py-3 dark:bg-white/5">
                  <div className="text-xl font-black">{quizzes.length}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-100 dark:text-indigo-100">Quizzes</div>
                </div>
                <div className="rounded-2xl bg-white/10 px-4 py-3 dark:bg-white/5">
                  <div className="text-xl font-black">{attemptsCount}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-100 dark:text-indigo-100">Attempts</div>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 p-4 sm:p-6">
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-300">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {lastCompleted && !activeQuiz && !result && (
              <div role="status" className="flex flex-col justify-between gap-3 rounded-2xl border border-green-200 bg-green-50 p-4 dark:border-green-900/70 dark:bg-green-950/30 sm:flex-row sm:items-center">
                <div>
                  <p className="font-bold text-green-900 dark:text-green-200">Practice set complete</p>
                  <p className="mt-1 text-sm text-green-800 dark:text-green-300">You scored {lastCompleted.score} out of {lastCompleted.total}. Your answers and explanations are saved below.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewingQuizMap((previous) => ({ ...previous, [lastCompleted.quizId]: true }))}
                  className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-green-800 shadow-sm hover:bg-green-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 dark:bg-slate-800 dark:text-green-300 dark:hover:bg-slate-700 dark:focus-visible:ring-green-400"
                >
                  Review answers
                </button>
              </div>
            )}

            {isLoading ? (
              <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-8 text-sm font-medium text-slate-500 dark:bg-slate-900/50 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading your practice sets...
              </div>
            ) : quizzes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900/45">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
                  <HelpCircle className="h-6 w-6" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Your first practice set starts with a conversation</h3>
                <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500 dark:text-slate-400">
                  Ask your tutor to build questions from this session&apos;s materials. You can choose a topic, difficulty, and what you want to practise.
                </p>
                <button
                  type="button"
                  onClick={askTutorToCreateQuiz}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-violet-700 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#18211f]"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask my tutor for a quiz
                </button>
                <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">No content is generated until you ask.</p>
              </div>
            ) : (
              <div className="flex w-full flex-col gap-3">
                {quizzes.map((quiz) => {
                  const attempts = quizAttemptsMap[quiz.id] || [];
                  const latestAttempt = attempts[0];
                  const draftCount = Object.keys(readQuizDraft(userId, quiz)).length;
                  const bestScore = attempts.reduce((best, attempt) => Math.max(best, Number(attempt.score || 0)), 0);
                  return (
                    <article key={quiz.id} className="w-full rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-indigo-300 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900/45 dark:hover:border-indigo-700">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">{quiz.source === "ai" ? "Tutor-made" : "Practice set"}</p>
                          <h3 className="mt-1 font-bold text-slate-900 dark:text-slate-100">{quiz.title}</h3>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {quiz.questions.length} {quiz.questions.length === 1 ? "question" : "questions"}
                        </span>
                      </div>
                      {latestAttempt ? (
                        <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-xs dark:bg-slate-800/70">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">
                            Latest {latestAttempt.score}/{latestAttempt.total}
                            {attempts.length > 1 && ` · best ${bestScore}/${latestAttempt.total}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReviewingQuizMap((previous) => ({ ...previous, [quiz.id]: !previous[quiz.id] }))}
                            className="rounded font-bold text-indigo-700 hover:text-indigo-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300 dark:hover:text-indigo-200 dark:focus-visible:ring-indigo-400"
                          >
                            {reviewingQuizMap[quiz.id] ? "Hide review" : "Review"}
                          </button>
                        </div>
                      ) : (
                        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Ready when you are. Take your time and learn from each answer.</p>
                      )}
                      {reviewingQuizMap[quiz.id] && latestAttempt && (
                        <div className="mt-3 space-y-2">
                          {(latestAttempt.answers || []).map((answer, index) => {
                            const question = quiz.questions.find((item) => item.id === answer.question_id) || quiz.questions[index];
                            if (!question) return null;
                            return (
                              <div key={answer.question_id || index} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
                                <p className="break-words font-semibold text-slate-800 dark:text-slate-200">{index + 1}. {question.question}</p>
                                <p className={`mt-1 font-semibold ${answer.correct ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}`}>
                                  Your answer: {question.options?.[answer.selected_index] || "Not answered"}
                                </p>
                                {!answer.correct && (
                                  <p className="mt-1 text-green-700 dark:text-green-400">Correct answer: {question.options?.[question.correctIndex]}</p>
                                )}
                                {question.explanation && <p className="mt-1 leading-5 text-slate-500 dark:text-slate-400">{question.explanation}</p>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => startQuiz(quiz.id)}
                        className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#18211f] ${theme?.quizAccentButton || "bg-green-600 text-white hover:bg-green-700 dark:bg-green-500 dark:hover:bg-green-400"}`}
                      >
                        {latestAttempt ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                        {draftCount ? `Continue (${draftCount} of ${quiz.questions.length} answered)` : latestAttempt ? "Retake practice set" : "Start practice set"}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
            {!isLoading && quizzes.length > 0 && (
              <p className="px-1 text-xs text-slate-400 dark:text-slate-500">
                {totalQuestions} questions across {quizzes.length} practice {quizzes.length === 1 ? "set" : "sets"} · your attempts are saved to this session.
              </p>
            )}
          </div>
        </section>
      </div>

      {(activeQuiz || result) && (
        <QuizModal
          quiz={activeQuiz}
          answers={answers}
          theme={theme}
          saving={Boolean(savingId)}
          onSelectAnswer={selectAnswer}
          onSubmit={finishQuiz}
          onClose={closeQuiz}
          onTryAgain={tryAgain}
          onDone={closeQuiz}
          result={result}
          keepsAnswers
        />
      )}
    </>
  );
}

export default PracticeQuestions;
