// Keeps a student's cards on this device, and the reviews that still have to reach the server.
import supabase from "./supabase.js";
import { deleteRecords, readRecord, updateRecord, writeRecord } from "./deviceStore.js";
import { isConnectionError, pauseConnection, withTimeout } from "./connection.js";

export const REVIEWS_CHANGED = "hyper-tutor-offline-reviews";
const BATCH = 100;
const REQUEST_MS = 15_000;
const BATCH_MS = 40_000;

const deckKey = (userId) => `deck:${userId}`;
const pendingKey = (userId) => `reviews:${userId}`;
const announce = () => globalThis.window?.dispatchEvent(new Event(REVIEWS_CHANGED));
const time = (value) => new Date(value || 0).getTime();

// Counts sign-outs, so that a slow download can't put cards back on the device afterwards.
let clearings = 0;

/** Call before downloading cards. The result saves them, unless the student has signed out since. */
export function deckSaver(userId) {
  const startedAt = clearings;
  return async (deck) => {
    if (clearings !== startedAt) return;
    try {
      // One student's cards at a time on a shared device.
      await deleteRecords((key) => key.startsWith("deck:") && key !== deckKey(userId));
      await writeRecord(deckKey(userId), deck);
      announce();
    } catch (error) {
      console.warn("Unable to keep the cards on this device:", error);
    }
  };
}

/** The saved { cards, schedules }, or null. */
export async function readDeck(userId) {
  try {
    return (await readRecord(deckKey(userId))) ?? null;
  } catch {
    return null;
  }
}

/** Keeps the saved copy in step with a review that reached the server. */
export async function noteSavedReview(userId, schedule) {
  try {
    await updateRecord(deckKey(userId), (deck) => deck && { ...deck, schedules: withReviews(deck.schedules, [schedule]) });
  } catch {
    // The next download corrects it.
  }
}

/** Removes the cards. Reviews that were never sent stay: they hold no text, and are sent when their owner signs in again. */
export async function clearDecks() {
  clearings += 1;
  try {
    await deleteRecords((key) => key.startsWith("deck:"));
    announce();
  } catch (error) {
    console.warn("Unable to clear the cards on this device:", error);
  }
}

/** Reviews that wait to be sent, as { [cardId]: schedule }. */
export async function readPending(userId) {
  try {
    return (await readRecord(pendingKey(userId))) ?? {};
  } catch {
    return {};
  }
}

/** Throws when the device can't save it, so that the student is told. */
export async function queueReview(userId, schedule) {
  await updateRecord(pendingKey(userId), (pending) => ({ ...pending, [schedule.flashcard_id]: schedule }));
  announce();
}

/** Schedules as they will be once `reviews` are sent. The newest review of a card counts. */
export function withReviews(schedules, reviews) {
  const byCard = new Map(schedules.map((schedule) => [schedule.flashcard_id, schedule]));
  reviews.forEach((review) => {
    const known = byCard.get(review.flashcard_id);
    if (!known || time(review.last_reviewed_at) >= time(known.last_reviewed_at)) byCard.set(review.flashcard_id, { ...known, ...review });
  });
  return [...byCard.values()];
}

/** Which waiting reviews to save, given what the server has now. */
export function planSync(pending, existingIds, serverSchedules) {
  const exists = new Set(existingIds);
  const onServer = new Map(serverSchedules.map((schedule) => [schedule.flashcard_id, schedule]));
  // A card can be deleted on another device in the meantime.
  const reviewed = pending.filter((review) => exists.has(review.flashcard_id));
  const save = reviewed
    // A later review on another device wins.
    .filter((review) => time(onServer.get(review.flashcard_id)?.last_reviewed_at) < time(review.last_reviewed_at))
    // created_at is the day a card was first studied. It counts towards the daily limit of new cards.
    .map((review) => ({ ...review, created_at: onServer.get(review.flashcard_id)?.created_at ?? review.created_at }));
  return { save, reviewed };
}

// Without a limit, one request that never gets an answer would hold up every later attempt.
async function must(query) {
  const { data, error } = await query.abortSignal(AbortSignal.timeout(REQUEST_MS));
  if (error) throw error;
  return data ?? [];
}

async function sendBatch(userId, batch) {
  const ids = batch.map((review) => review.flashcard_id);
  const [cards, schedules] = await Promise.all([
    must(supabase.from("session_flashcards").select("id").eq("user_id", userId).in("id", ids)),
    must(supabase.from("flashcard_schedules").select("flashcard_id, last_reviewed_at, created_at").eq("user_id", userId).in("flashcard_id", ids)),
  ]);
  const { save, reviewed } = planSync(batch, cards.map((card) => card.id), schedules);
  if (save.length) {
    await must(supabase.from("flashcard_schedules").upsert(save.map((row) => ({ ...row, user_id: userId })), { onConflict: "flashcard_id" }));
  }
  await updateRecord(pendingKey(userId), (pending = {}) => {
    const left = { ...pending };
    batch.forEach((sent) => {
      // The student may have reviewed the card again while this was on its way.
      if (left[sent.flashcard_id]?.last_reviewed_at === sent.last_reviewed_at) delete left[sent.flashcard_id];
    });
    return left;
  });
  announce();
  if (reviewed.length) {
    // For quests and history. As with a review made online, a failure here doesn't undo the review.
    await must(supabase.from("flashcard_reviews").insert(reviewed.map((review) => ({ flashcard_id: review.flashcard_id }))))
      .catch((error) => console.error("Unable to record the reviews made offline:", error));
  }
  return reviewed.length;
}

let syncing = null;

/** Sends the waiting reviews and returns how many there were. Throws if that fails; whatever wasn't sent stays. */
export function syncReviews(userId) {
  const send = async () => {
    // Read the list again each time, because the student may still be reviewing.
    const nextBatch = async () => Object.values(await readPending(userId)).slice(0, BATCH);
    let sent = 0;
    try {
      for (let batch = await nextBatch(); batch.length; batch = await nextBatch()) {
        sent += await withTimeout(sendBatch(userId, batch), BATCH_MS);
      }
    } catch (error) {
      if (isConnectionError(error)) pauseConnection();
      throw error;
    }
    return sent;
  };
  // Two open tabs would otherwise record the same review twice.
  const locks = globalThis.navigator?.locks;
  syncing ??= (locks ? locks.request("hyper-tutor-sync-reviews", send) : send()).finally(() => { syncing = null; });
  return syncing;
}
