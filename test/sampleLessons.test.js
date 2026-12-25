import assert from "node:assert/strict";
import test from "node:test";
import { QUESTION_STEPS } from "../src/lib/onboarding.js";
import { SAMPLE_LESSONS } from "../src/lib/sampleLessons.js";

test("every sample question has one right answer and helps with each wrong one", () => {
  for (const { id, questions } of SAMPLE_LESSONS) {
    assert.equal(questions.length, 3, id);
    for (const { prompt, options, explanation } of questions) {
      assert.equal(options.filter((option) => option.correct).length, 1, prompt);
      assert.ok(options.every((option) => option.correct || option.feedback), prompt);
      assert.equal(new Set(options.map((option) => option.text)).size, options.length, prompt);
      assert.ok(explanation, prompt);
    }
  }
});

test("each lesson's subject is one that onboarding offers", () => {
  const offered = QUESTION_STEPS.find((step) => step.id === "subjects").options;
  assert.ok(SAMPLE_LESSONS.every((lesson) => offered.includes(lesson.subject)));
});
