import supabase from "./supabase.js";
import { hasConnection, isConnectionError, pauseConnection, resumeConnection, withTimeout } from "./connection.js";
import { normalizeFlashcard } from "./flashcardText.js";
import { copySaver, readCopy } from "./offline.js";
import { noteSavedReview, queueReview, readPending, syncReviews, withReviews } from "./offlineReviews.js";
import { buildReviewQueue, scheduleCard } from "./spacedRepetition.js";

const PAGE_SIZE = 1000;
const WAIT_MS = 8000;
const SCHEDULE_COLUMNS = "flashcard_id, interval_days, ease, repetitions, lapses, due_at, last_reviewed_at, created_at";

// Supabase returns at most 1000 rows per request.
async function fetchAllRows(buildQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

async function downloadDeck(userId) {
  const save = copySaver("deck", userId);
  const [cards, schedules] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from("session_flashcards")
        .select("id, session_id, question, answer, created_at")
        .eq("user_id", userId)
        .order("created_at")
        .order("id")
    ),
    fetchAllRows(() =>
      supabase
        .from("flashcard_schedules")
        .select(SCHEDULE_COLUMNS)
        .eq("user_id", userId)
        .order("flashcard_id")
    ),
  ]);
  const deck = { cards, schedules };
  await save(deck);
  resumeConnection();
  return deck;
}

/** Today's cards. Without a connection they come from this device, and `fromDevice` is true. */
export async function loadReviewQueue(userId) {
  const saved = await readCopy("deck", userId);
  let deck = null;
  if (!saved || hasConnection()) {
    const download = async () => {
      // First send what was reviewed offline, so that it isn't handed out again.
      await syncReviews(userId).catch((error) => console.warn("Reviews are still waiting to be sent:", error));
      return downloadDeck(userId);
    };
    try {
      deck = await (saved ? withTimeout(download(), WAIT_MS) : download());
    } catch (error) {
      if (!saved) throw error;
      console.warn("Using the cards saved on this device:", error);
      if (isConnectionError(error)) pauseConnection();
    }
  }

  const { cards, schedules } = deck ?? saved;
  const pending = Object.values(await readPending(userId));
  const usable = cards.map(normalizeFlashcard).filter((card) => card.question && card.answer);
  return { ...buildReviewQueue(usable, withReviews(schedules, pending)), totalCards: usable.length, fromDevice: !deck };
}

/** Saves a review, on this device if there is no connection. Then `queued` is true and it is sent later. */
export async function saveReview(userId, { card, schedule }, grade) {
  const next = scheduleCard(schedule, grade);
  if (hasConnection()) {
    try {
      const { data, error } = await withTimeout(
        supabase
          .from("flashcard_schedules")
          .upsert({ flashcard_id: card.id, user_id: userId, ...next }, { onConflict: "flashcard_id" })
          .select(SCHEDULE_COLUMNS)
          // Cancelled for good, so that it can't arrive after a later review of the same card.
          .abortSignal(AbortSignal.timeout(WAIT_MS))
          .single(),
        WAIT_MS
      );
      if (error) throw error;
      await noteSavedReview(userId, data);
      return data;
    } catch (error) {
      if (!isConnectionError(error)) throw error;
      pauseConnection();
    }
  }
  const review = { flashcard_id: card.id, ...next, created_at: schedule?.created_at ?? next.last_reviewed_at };
  await queueReview(userId, review);
  return { ...review, queued: true };
}

/** True when the flashcard_schedules migration has not been applied yet. */
export function isReviewSetupMissing(error) {
  return error?.code === "42P01" || error?.code === "PGRST205";
}
