import test from "node:test";
import assert from "node:assert/strict";
import { describeCompletionError } from "../src/lib/sessionService.js";
import { describeDevice } from "../src/lib/device.js";
import { groupReactions } from "../src/lib/communityChat.js";
import { gradeQuiz } from "../src/lib/quizQuestions.js";

test("finishing too early says how much longer to study", () => {
  assert.match(describeCompletionError({ message: "STUDY_TIME_TOO_SHORT", details: "7" }), /7 more minutes/);
  assert.match(describeCompletionError({ message: "STUDY_TIME_TOO_SHORT", details: "1" }), /1 more minute /);
  assert.match(describeCompletionError({ message: "Failed to fetch" }), /try again/);
});

test("describeDevice names the browser and system", () => {
  assert.equal(describeDevice("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"), "Chrome on Android");
  assert.equal(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1"), "Safari on iPhone or iPad");
  assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36 Edg/130.0"), "Edge on Windows");
  assert.equal(describeDevice(null), "Web browser");
});

test("groupReactions collects people by message and emoji", () => {
  assert.deepEqual(groupReactions([
    { message_id: "m1", user_id: "a", emoji: "👍" },
    { message_id: "m1", user_id: "b", emoji: "👍" },
    { message_id: "m2", user_id: "a", emoji: "🎉" },
  ]), { m1: { "👍": ["a", "b"] }, m2: { "🎉": ["a"] } });
  assert.deepEqual(groupReactions(null), {});
});

test("gradeQuiz scores answers and treats skipped questions as wrong", () => {
  const questions = [{ id: "a", correctIndex: 1 }, { id: "b", correctIndex: 0 }];
  assert.deepEqual(gradeQuiz(questions, { a: 1 }), {
    answers: [
      { question_id: "a", selected_index: 1, correct: true },
      { question_id: "b", selected_index: undefined, correct: false },
    ],
    score: 1,
    total: 2,
  });
});
