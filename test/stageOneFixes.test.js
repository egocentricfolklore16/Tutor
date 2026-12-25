import test from "node:test";
import assert from "node:assert/strict";
import { normalizeQuizQuestion, normalizeQuizzes } from "../src/lib/quizQuestions.js";
import { clearQuizDraft, readQuizDraft, saveQuizDraft } from "../src/lib/quizDrafts.js";
import { minutesLeft, pickNextSession } from "../src/lib/nextSession.js";
import { QUESTION_STEPS, validateDisplayName } from "../src/lib/onboarding.js";
import { getLearningStyleSuggestion } from "../src/lib/learningStyle.js";
import { canonicalGoal, PRIMARY_GOAL_NOTES } from "../src/lib/primaryGoal.js";
import { usageBlock } from "../supabase/functions/ai-tutor-chat/limits.ts";
import { PaymentRejectedError, processVerifiedPayment, webhookStatusFor } from "../supabase/functions/_shared/payment-processor.ts";

const row = (options, correct = 0) => ({ id: "q", position: 0, question: "What?", options, correct_index: correct });

test("quizzes accept the two to six options the database allows", () => {
  assert.equal(normalizeQuizQuestion(row(["a", "b", "c", "d", "e", "f"], 5), 0).correctIndex, 5);
  assert.equal(normalizeQuizQuestion({ ...row(["a", "b", "c", "d", "e"]), correct_index: undefined, correct_answer: "E" }, 0).correctIndex, 4);
  assert.throws(() => normalizeQuizQuestion(row(["a"]), 0), /two and six/);
  assert.throws(() => normalizeQuizQuestion(row(["a", "b", "c", "d", "e", "f", "g"]), 0), /two and six/);
  assert.throws(() => normalizeQuizQuestion(row(["a", "b"], 2), 0), /invalid correct answer/);
});

test("one damaged quiz does not hide the others", (t) => {
  t.mock.method(console, "error", () => {});
  const { quizzes, skipped } = normalizeQuizzes([
    { id: "good", questions: [row(["a", "b"])] },
    { id: "bad", questions: [row(["a", ""])] },
  ]);
  assert.deepEqual(quizzes.map((quiz) => quiz.id), ["good"]);
  assert.equal(skipped, 1);
  assert.deepEqual(normalizeQuizzes(null), { quizzes: [], skipped: 0 });
});

const memoryStorage = () => {
  const map = new Map();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) };
};
const quiz = { id: "z", questions: [{ id: "a", options: ["1", "2"] }, { id: "b", options: ["1", "2"] }] };

test("quiz answers survive a reload, per person, until submitted", () => {
  const storage = memoryStorage();
  saveQuizDraft("me", "z", { a: 1 }, storage, 1000);
  assert.deepEqual(readQuizDraft("me", quiz, storage, 2000), { a: 1 });
  assert.deepEqual(readQuizDraft("someone-else", quiz, storage, 2000), {});
  clearQuizDraft("me", "z", storage);
  assert.deepEqual(readQuizDraft("me", quiz, storage, 2000), {});
});

test("quiz drafts that are old, damaged or no longer fit are ignored", () => {
  const storage = memoryStorage();
  saveQuizDraft("me", "z", { a: 9, b: 0, gone: 1 }, storage, 1000);
  assert.deepEqual(readQuizDraft("me", quiz, storage, 1000), { b: 0 });
  assert.deepEqual(readQuizDraft("me", quiz, storage, 1000 + 15 * 86400000), {});
  storage.setItem("hyper-tutor-quiz-draft:me:z", "{oops");
  assert.deepEqual(readQuizDraft("me", quiz, storage), {});
  assert.deepEqual(readQuizDraft("me", quiz, null), {});
  assert.doesNotThrow(() => saveQuizDraft("me", "z", {}, { setItem() { throw new Error("full"); } }));
});

test("the home page offers started work first, then the plan, then missed sessions", () => {
  const now = new Date(2026, 11, 25, 12, 0);
  const session = (id, Date, extra = {}) => ({ id, Date, Start: "09:00:00", Duration: 1, session_status: "active", time_left: null, elapsed_seconds: 0, ...extra });
  const missed = session(1, "2026-12-20");
  const today = session(2, "2026-12-25");
  const later = session(3, "2026-12-28");
  const paused = session(4, "2026-12-10", { session_status: "paused", time_left: 1200, paused_at: "2026-12-24T10:00:00Z" });
  const olderPaused = session(5, "2026-12-24", { session_status: "paused", time_left: 60, paused_at: "2026-12-20T10:00:00Z" });
  const pick = (...list) => { const next = pickNextSession(list, now); return next && [next.session.id, next.kind]; };
  assert.deepEqual(pick(missed, today, later, olderPaused, paused), [4, "resume"]);
  assert.deepEqual(pick(later, missed, today), [2, "today"]);
  assert.deepEqual(pick(missed, later), [3, "upcoming"]);
  assert.deepEqual(pick(missed), [1, "missed"]);
  assert.equal(pick({ ...paused, session_status: "completed" }), null);
  assert.equal(pickNextSession(null, now), null);
  assert.equal(minutesLeft(paused), 20);
  assert.equal(minutesLeft(today), 60);
});

test("names in any alphabet are accepted, and symbols still are not", () => {
  for (const name of ["Zoë", "Adébáyọ̀", "Ngọzi", "李小龙", "محمد", "O’Connor"]) assert.equal(validateDisplayName(name), null, name);
  assert.match(validateDisplayName("Alex<b>"), /only contain/);
});

test("every onboarding answer means something in the rest of the app", () => {
  const options = (id) => QUESTION_STEPS.find((step) => step.id === id).options;
  // Onboarding no longer asks this, but earlier students have these answers saved.
  for (const style of ["Explanations", "Practice questions", "Examples", "Quizzes", "Step-by-step"]) assert.notEqual(getLearningStyleSuggestion(style).label, "Adaptable Learner", style);
  assert.equal(getLearningStyleSuggestion("Quizzes, Examples").label, "Practice-First Learner");
  for (const goal of options("primary_goal").filter((goal) => goal !== "Just curious")) assert.ok(PRIMARY_GOAL_NOTES[goal], goal);
  assert.equal(canonicalGoal("Pass an exam"), "Prepare for an exam");
  assert.equal(canonicalGoal("Just curious"), "Just curious");
  assert.equal(canonicalGoal(undefined), undefined);
});

test("the tutor stops when usage is over the limit or can't be checked", () => {
  assert.equal(usageBlock({ recent: 3, today: 20, failed: false }), null);
  assert.equal(usageBlock({ recent: 30, today: 30, failed: false }).status, 429);
  assert.equal(usageBlock({ recent: 0, today: 150, failed: false }).status, 429);
  assert.equal(usageBlock({ recent: 0, today: 10, failed: false }, 10).retryAfter, "3600");
  assert.equal(usageBlock({ recent: null, today: null, failed: true }).status, 503);
});

test("only final payment problems are acknowledged to Paystack", async () => {
  assert.equal(webhookStatusFor(new PaymentRejectedError("wrong amount")), 200);
  assert.equal(webhookStatusFor(new Error("database is down")), 500);

  const client = (planError) => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null, error: planError }) }) }) }) });
  const pay = (planError) => processVerifiedPayment({
    supabaseClient: client(planError), reference: "r1",
    paystackData: { amount: 100, status: "success", metadata: { planId: "pro", userId: "u1" } },
  }).catch((error) => webhookStatusFor(error));
  assert.equal(await pay({ code: "PGRST116", message: "no rows" }), 200);
  assert.equal(await pay({ code: "57014", message: "timeout" }), 500);
});

test("reaching the daily limit shows the server's own message", async () => {
  const { describeTutorError } = await import("../src/lib/aiTutor.js");
  const failure = (status, body) => ({ context: { status, json: async () => body } });
  assert.equal((await describeTutorError(failure(429, { error: "Daily limit" }))).message, "Daily limit");
  assert.match((await describeTutorError(failure(429, {}))).message, /wait a minute/);
  assert.match((await describeTutorError(failure(503, { error: "x" }))).message, /busy/);
});
