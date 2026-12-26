import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { gamificationService } from "../../features/gamification/services/gamificationService.js";
import { syncAndCheckAchievements } from "../../lib/achievementSync.js";
import { OFFLINE_CHANGED, readCopy } from "../../lib/offline.js";
import { readLocalNotes, readWaitingNotes, refreshNotesCopy, syncNotes } from "../../lib/offlineNotes.js";
import { readPending, syncReviews } from "../../lib/offlineReviews.js";

const RETRY_MS = 30_000;
const LINK_STYLE = "inline-flex min-h-11 items-center font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300";
const count = (number, name) => (number ? `${number} ${name}${number === 1 ? "" : "s"}` : "");

const sendWaiting = (userId) => {
  const warn = (error) => console.warn("Work is still waiting to be sent:", error);
  syncReviews(userId).then((sent) => sent && gamificationService.checkAndClaimQuests()).catch(warn);
  syncNotes(userId).then((sent) => sent && syncAndCheckAchievements({ quiet: false })).catch(warn);
};

/** Sends reviews and notes made offline once there is a connection, and says what works until then. */
function OfflineNotice({ userId }) {
  const { pathname } = useLocation();
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [saved, setSaved] = useState({ reviews: 0, notes: 0, hasCards: false, hasNotes: false });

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
      const [reviews, waitingNotes, deck, notes] = await Promise.all([readPending(userId), readWaitingNotes(userId), readCopy("deck", userId), readLocalNotes(userId)]);
      if (!active) return;
      setSaved({ reviews: Object.keys(reviews).length, notes: waitingNotes.length, hasCards: Boolean(deck?.cards.length), hasNotes: Boolean(notes?.length) });
    };
    refresh();
    window.addEventListener(OFFLINE_CHANGED, refresh);
    return () => {
      active = false;
      window.removeEventListener(OFFLINE_CHANGED, refresh);
    };
  }, [userId]);

  useEffect(() => {
    if (userId && online) refreshNotesCopy(userId).catch((error) => console.warn("Unable to copy the notes to this device:", error));
  }, [userId, online]);

  const total = saved.reviews + saved.notes;
  const hasWaiting = total > 0;
  useEffect(() => {
    if (!userId || !online || !hasWaiting) return undefined;
    sendWaiting(userId);
    const timer = setInterval(sendWaiting, RETRY_MS, userId);
    return () => clearInterval(timer);
  }, [userId, online, hasWaiting]);

  const page = pathname.toLowerCase();
  const waiting = `${[count(saved.reviews, "review"), count(saved.notes, "note")].filter(Boolean).join(" and ")} ${total === 1 ? "is" : "are"} saved on this device and will be sent when you're back online.`;

  return (
    <div role="status">
      {!online && (
        <p className="flex items-center gap-x-2 border-b border-slate-200 bg-slate-100 px-5 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 md:px-10">
          <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            You&apos;re offline.{hasWaiting ? ` ${waiting}` : ""}{" "}
            {saved.hasCards && !page.startsWith("/review") && <Link to="/review" className={`mr-4 ${LINK_STYLE}`}>Review your flashcards</Link>}
            {!page.startsWith("/library") && <Link to="/Library" className={LINK_STYLE}>{saved.hasNotes ? "Open your notes" : "Write a note"}</Link>}
          </span>
        </p>
      )}
    </div>
  );
}

export default OfflineNotice;
