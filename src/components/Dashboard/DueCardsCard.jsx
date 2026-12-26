import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Layers3 } from "lucide-react";
import { Link } from "react-router-dom";
import { useProfile } from "../../app/ProfileContext";
import { isReviewSetupMissing, loadReviewQueue } from "../../lib/reviewService.js";

function DueCardsCard({ onReady }) {
  const { userId } = useProfile();
  const [review, setReview] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setFailed(false);
    try {
      setReview(await loadReviewQueue(userId));
    } catch (error) {
      console.error("Unable to load cards due today:", error);
      setFailed(!isReviewSetupMissing(error));
    }
    onReady?.("cards");
  }, [userId, onReady]);

  useEffect(() => {
    load();
  }, [load]);

  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        We couldn&apos;t check your cards due today.
        <button type="button" onClick={load} className="min-h-11 rounded-xl px-3 font-semibold text-emerald-700 dark:text-emerald-300">Try again</button>
      </div>
    );
  }
  if (!review?.totalCards) return null;

  const total = review.queue.length;
  return (
    <section aria-labelledby="due-cards-title" className="flex flex-wrap items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 sm:p-5">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white"><Layers3 className="h-6 w-6" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <h2 id="due-cards-title" className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">
          {total ? `${total} card${total === 1 ? "" : "s"} due today` : "No cards due today"}
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300">
          {total ? `${review.dueCount} to review, ${review.newCount} new` : "You're all caught up."}
        </p>
      </div>
      {total > 0 && (
        <Link to="/review" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2">
          Start review <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

export default DueCardsCard;
