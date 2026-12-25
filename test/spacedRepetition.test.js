import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewQueue, formatInterval, scheduleCard } from "../src/lib/spacedRepetition.js";
import { normalizeFlashcard } from "../src/lib/flashcardText.js";
import { isReviewSetupMissing } from "../src/lib/reviewService.js";

const now = new Date(2026, 11, 25, 22, 30);
const mature = { interval_days: 10, ease: 2.5, repetitions: 3, lapses: 0 };

test("new cards start with short intervals and fall due at local midnight", () => {
  assert.deepEqual(["hard", "good", "easy"].map((g) => scheduleCard(null, g, now).interval_days), [1, 2, 4]);
  assert.equal(scheduleCard(null, "hard", now).due_at, new Date(2026, 11, 26).toISOString());
});

test("intervals grow in grade order and always increase", () => {
  assert.deepEqual(["hard", "good", "easy"].map((g) => scheduleCard(mature, g, now).interval_days), [12, 25, 33]);
  const short = { ...mature, interval_days: 1, ease: 1.3 };
  assert.deepEqual(["hard", "good", "easy"].map((g) => scheduleCard(short, g, now).interval_days), [2, 3, 4]);
});

test("forgetting resets a learned card but does not penalise a new one", () => {
  const lapsed = scheduleCard(mature, "again", now);
  assert.equal(lapsed.interval_days, 0);
  assert.equal(lapsed.repetitions, 0);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.ease, 2.3);
  assert.equal(lapsed.due_at, now.toISOString());
  assert.equal(scheduleCard(null, "again", now).ease, 2.5);
  assert.equal(scheduleCard(null, "again", now).lapses, 0);
});

test("ease and interval stay within the database limits", () => {
  let low = mature;
  let high = mature;
  for (let i = 0; i < 30; i += 1) {
    low = scheduleCard(low, "hard", now);
    high = scheduleCard(high, "easy", now);
  }
  assert.equal(low.ease, 1.3);
  assert.equal(high.ease, 3.5);
  assert.equal(high.interval_days, 365);
  assert.throws(() => scheduleCard(null, "perfect", now), /Unknown review grade/);
});

test("queue puts overdue cards first, limits new cards and skips future ones", () => {
  const cards = [1, 2, 3, 4, 5].map((id) => ({ id }));
  const old = new Date(2026, 11, 1).toISOString();
  const schedules = [
    { flashcard_id: 1, due_at: new Date(2026, 11, 25).toISOString(), created_at: old },
    { flashcard_id: 2, due_at: new Date(2026, 11, 20).toISOString(), created_at: old },
    { flashcard_id: 3, due_at: new Date(2026, 11, 30).toISOString(), created_at: new Date(2026, 11, 25, 9).toISOString() },
  ];
  const result = buildReviewQueue(cards, schedules, now, 2);
  assert.deepEqual(result.queue.map(({ card }) => card.id), [2, 1, 4]);
  assert.equal(result.dueCount, 2);
  assert.equal(result.newCount, 1);
  assert.equal(result.nextDueAt.getTime(), new Date(2026, 11, 26).getTime());
});

test("review helpers format intervals, clean card text and detect a missing table", () => {
  assert.deepEqual([0, 5, 60, 365].map(formatInterval), ["Soon", "5d", "2mo", "1y"]);
  assert.equal(normalizeFlashcard({ question: '{"question":"What is ATP?"}', answer: "Energy" }).question, "What is ATP?");
  assert.equal(isReviewSetupMissing({ code: "PGRST205" }), true);
  assert.equal(isReviewSetupMissing({ code: "500" }), false);
});
