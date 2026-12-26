// Keeps a student's cards on this device, and the reviews that still have to reach the server.
import supabase from "./supabase.js";
import { updateRecord } from "./deviceStore.js";
import { announce, changeCopy, makeSender, must, readWaiting } from "./offline.js";

const BATCH = 100;

const pendingKey = (userId) => `reviews:${userId}`;
const time = (value) => new Date(value || 0).getTime();

/** Keeps the saved copy in step with a review that reached the server. */
export const noteSavedReview = (userId, schedule) =>
  changeCopy("deck", userId, (deck) => ({ ...deck, schedules: withReviews(deck.schedules, [schedule]) }));

/** Reviews that wait to be sent, as { [cardId]: schedule }. They hold no text, so they stay on the device after signing out. */
export const readPending = (userId) => readWaiting(pendingKey(userId));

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

export const syncReviews = makeSender("reviews", async (userId) => {
  // Read again for each batch, because the student may still be reviewing.
  const batch = Object.values(await readPending(userId)).slice(0, BATCH);
  if (!batch.length) return null;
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
});
