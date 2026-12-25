import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Layers3 } from "lucide-react";
import { Link } from "react-router-dom";
import { useProfile } from "../../app/ProfileContext";
import { gamificationService } from "../../features/gamification";
import { isReviewSetupMissing, loadReviewQueue, saveReview } from "../../lib/reviewService.js";
import { formatInterval, GRADES, scheduleCard } from "../../lib/spacedRepetition.js";
import PageContainer from "../common/PageContainer";

const GRADE_STYLES = {
  again: { label: "Again", className: "bg-rose-600 hover:bg-rose-700" },
  hard: { label: "Hard", className: "bg-amber-700 hover:bg-amber-800" },
  good: { label: "Good", className: "bg-emerald-700 hover:bg-emerald-800" },
  easy: { label: "Easy", className: "bg-sky-700 hover:bg-sky-800" },
};
const primaryButton = "inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2";

function Message({ icon: Icon, title, children }) {
  return (
    <div className="flex min-h-72 flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <Icon className="h-10 w-10 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100">{title}</h2>
      {children}
    </div>
  );
}

const messageText = "mt-2 max-w-md text-sm leading-6 text-slate-600 dark:text-slate-300";

function ReviewPage() {
  const { profile, isLoading: isProfileLoading } = useProfile();
  const userId = profile?.user_id;
  const [status, setStatus] = useState("loading");
  const [queue, setQueue] = useState([]);
  const [summary, setSummary] = useState({ totalCards: 0, nextDueAt: null });
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [firstTry, setFirstTry] = useState({});
  const savingRef = useRef(false);
  const loggedCardsRef = useRef(new Set());
  const showButtonRef = useRef(null);
  const answerRef = useRef(null);

  const load = useCallback(async () => {
    if (!userId) {
      setStatus(isProfileLoading ? "loading" : "error");
      return;
    }
    setStatus("loading");
    try {
      const review = await loadReviewQueue(userId);
      setQueue(review.queue);
      setSummary({ totalCards: review.totalCards, nextDueAt: review.nextDueAt });
      setFirstTry({});
      setRevealed(false);
      setStatus("ready");
    } catch (error) {
      console.error("Unable to load the review queue:", error);
      setStatus(isReviewSetupMissing(error) ? "unavailable" : "error");
    }
  }, [userId, isProfileLoading]);

  useEffect(() => {
    load();
  }, [load]);

  const current = queue[0];

  useEffect(() => {
    if (status !== "ready") return;
    (revealed ? answerRef : showButtonRef).current?.focus();
  }, [status, revealed, queue]);

  const grade = useCallback(async (value) => {
    if (!current || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await saveReview(userId, current, value);
      const { card } = current;
      setFirstTry((results) => (card.id in results ? results : { ...results, [card.id]: value !== "again" }));
      if (value !== "again") {
        const dueAt = new Date(saved.due_at);
        setSummary((state) => ({ ...state, nextDueAt: !state.nextDueAt || dueAt < state.nextDueAt ? dueAt : state.nextDueAt }));
      }
      // Forgotten cards go to the back of the queue so they come up again this session.
      setQueue(([, ...rest]) => (value === "again" ? [...rest, { card, schedule: saved }] : rest));
      setRevealed(false);

      if (!loggedCardsRef.current.has(card.id)) {
        loggedCardsRef.current.add(card.id);
        gamificationService.recordFlashcardReview(card.id).then(() => gamificationService.checkAndClaimQuests());
      }
    } catch (error) {
      console.error("Unable to save the review:", error);
      setSaveError("That review wasn't saved. Check your connection and choose again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [current, userId]);

  useEffect(() => {
    if (!revealed) return undefined;
    const handleKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (event.target.closest?.("input, textarea, select, [contenteditable], [role=dialog]")) return;
      const value = GRADES[Number(event.key) - 1];
      if (value) grade(value);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [revealed, grade]);

  const results = Object.values(firstTry);
  const remembered = results.filter(Boolean).length;
  const cleared = results.length - queue.filter(({ card }) => card.id in firstTry).length;
  const total = cleared + queue.length;
  const nextDue = summary.nextDueAt?.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  return (
    <PageContainer maxWidth="max-w-3xl" className="space-y-5">
      <header>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">Daily review</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Cards come back just before you&apos;re likely to forget them.</p>
      </header>

      {status === "loading" && (
        <div role="status" className="h-72 animate-pulse rounded-3xl bg-slate-200 motion-reduce:animate-none dark:bg-slate-800"><span className="sr-only">Loading your cards</span></div>
      )}

      {status === "unavailable" && (
        <Message icon={Layers3} title="Daily review isn't ready yet"><p className={messageText}>This feature is still being switched on. Your flashcards are safe in the Library.</p></Message>
      )}

      {status === "error" && (
        <Message icon={Layers3} title="We couldn't load your cards">
          <p className={messageText}>Check your connection and try again.</p>
          <button type="button" onClick={load} className={`mt-5 ${primaryButton}`}>Try again</button>
        </Message>
      )}

      {status === "ready" && !current && (
        summary.totalCards === 0 ? (
          <Message icon={Layers3} title="No flashcards yet">
            <p className={messageText}>Create cards in the Library or in a course, and they will show up here.</p>
            <Link to="/Library" className={`mt-5 ${primaryButton}`}>Go to Library</Link>
          </Message>
        ) : (
          <Message icon={CheckCircle2} title={results.length ? "Review complete" : "You're all caught up"}>
            {results.length > 0 && (
              <p className={messageText}>You reviewed {results.length} card{results.length === 1 ? "" : "s"} and remembered {remembered} on the first try.</p>
            )}
            {nextDue && <p className={messageText}>Next cards: <strong>{nextDue}</strong></p>}
            <Link to="/Dashboard" className={`mt-5 ${primaryButton}`}>Back to Dashboard</Link>
          </Message>
        )
      )}

      {status === "ready" && current && (
        <>
          <div>
            <div className="mb-2 flex justify-between text-sm font-semibold text-slate-700 dark:text-slate-200">
              <span>{queue.length} left</span>
              <span>{current.schedule ? "Review" : "New card"}</span>
            </div>
            <div role="progressbar" aria-label="Review progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={cleared} className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div className="h-full rounded-full bg-emerald-600 transition-[width] motion-reduce:transition-none" style={{ width: `${(cleared / total) * 100}%` }} />
            </div>
          </div>

          <article className="flex min-h-72 flex-col justify-center rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-10">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Question</p>
            <p className="mt-3 whitespace-pre-wrap break-words text-xl font-bold text-slate-900 dark:text-slate-100">{current.card.question}</p>
            {revealed && (
              <div ref={answerRef} tabIndex={-1} className="mt-6 border-t border-slate-200 pt-6 outline-none dark:border-slate-700">
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-300">Answer</p>
                <p className="mt-3 whitespace-pre-wrap break-words text-lg text-slate-800 dark:text-slate-200">{current.card.answer}</p>
              </div>
            )}
          </article>

          {saveError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-700 dark:border-rose-900 dark:text-rose-200">{saveError}</p>}

          {revealed ? (
            <div role="group" aria-label="How well did you remember?" className="pb-28 md:pb-0">
              <p className="mb-2 text-center text-sm text-slate-600 dark:text-slate-300">How well did you remember?<span className="hidden md:inline"> Press 1 to 4.</span></p>
              <div className="grid grid-cols-4 gap-2">
                {GRADES.map((value) => (
                  <button key={value} type="button" disabled={saving} onClick={() => grade(value)} className={`flex min-h-14 flex-col items-center justify-center rounded-xl text-sm font-bold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 ${GRADE_STYLES[value].className}`}>
                    {GRADE_STYLES[value].label}
                    <span className="text-xs font-semibold">{formatInterval(scheduleCard(current.schedule, value).interval_days)}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button ref={showButtonRef} type="button" onClick={() => setRevealed(true)} className={`w-full ${primaryButton} min-h-14`}>Show answer</button>
          )}
        </>
      )}
    </PageContainer>
  );
}

export default ReviewPage;
