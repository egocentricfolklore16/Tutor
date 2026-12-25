import supabase from "./supabase.js";
import { normalizeFlashcard } from "./flashcardText.js";
import { buildReviewQueue, scheduleCard } from "./spacedRepetition.js";

const PAGE_SIZE = 1000;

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

export async function loadReviewQueue(userId) {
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
        .select("flashcard_id, interval_days, ease, repetitions, lapses, due_at, created_at")
        .eq("user_id", userId)
        .order("flashcard_id")
    ),
  ]);

  const usable = cards.map(normalizeFlashcard).filter((card) => card.question && card.answer);
  return { ...buildReviewQueue(usable, schedules), totalCards: usable.length };
}

export async function saveReview(userId, { card, schedule }, grade) {
  const next = scheduleCard(schedule, grade);
  const { data, error } = await supabase
    .from("flashcard_schedules")
    .upsert({ flashcard_id: card.id, user_id: userId, ...next }, { onConflict: "flashcard_id" })
    .select("flashcard_id, interval_days, ease, repetitions, lapses, due_at, created_at")
    .single();
  if (error) throw error;
  return data;
}

/** True when the flashcard_schedules migration has not been applied yet. */
export function isReviewSetupMissing(error) {
  return error?.code === "42P01" || error?.code === "PGRST205";
}
