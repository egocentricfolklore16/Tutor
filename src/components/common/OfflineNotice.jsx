import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { gamificationService } from "../../features/gamification/services/gamificationService.js";
import { readDeck, readPending, REVIEWS_CHANGED, syncReviews } from "../../lib/offlineReviews.js";

const RETRY_MS = 30_000;

/** Sends reviews made offline once there is a connection, and says what works until then. */
function OfflineNotice({ userId }) {
  const { pathname } = useLocation();
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [saved, setSaved] = useState({ waiting: 0, hasCards: false });

  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    const refresh = async () => {
      const [pending, deck] = await Promise.all([readPending(userId), readDeck(userId)]);
      if (active) setSaved({ waiting: Object.keys(pending).length, hasCards: Boolean(deck?.cards.length) });
    };
    refresh();
    window.addEventListener(REVIEWS_CHANGED, refresh);
    return () => {
      active = false;
      window.removeEventListener(REVIEWS_CHANGED, refresh);
    };
  }, [userId]);

  const hasWaiting = saved.waiting > 0;
  useEffect(() => {
    if (!userId || !online || !hasWaiting) return undefined;
    const send = () =>
      syncReviews(userId)
        .then((sent) => sent && gamificationService.checkAndClaimQuests())
        .catch((error) => console.warn("Reviews are still waiting to be sent:", error));
    send();
    const timer = setInterval(send, RETRY_MS);
    return () => clearInterval(timer);
  }, [userId, online, hasWaiting]);

  const onReview = pathname.toLowerCase().startsWith("/review");
  const waiting = `${saved.waiting} review${saved.waiting === 1 ? " is" : "s are"} saved on this device and will be sent when you're back online.`;

  return (
    <div role="status">
      {!online && (
        <p className="flex items-center gap-x-2 border-b border-slate-200 bg-slate-100 px-5 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 md:px-10">
          <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            You&apos;re offline.{hasWaiting ? ` ${waiting}` : ""}{" "}
            {saved.hasCards && !onReview && (
              <Link to="/review" className="inline-flex min-h-11 items-center font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300">Review your flashcards</Link>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

export default OfflineNotice;
