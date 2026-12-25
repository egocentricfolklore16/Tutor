import test from "node:test";
import assert from "node:assert/strict";
import {
  validateDisplayName,
  validateStepAnswer,
  firstUnansweredStep,
  QUESTION_STEPS,
} from "../src/lib/onboarding.js";

test("validateDisplayName validates display name inputs correctly", () => {
  // Empty or missing
  assert.equal(validateDisplayName(""), "Name is required.");
  assert.equal(validateDisplayName("   "), "Name is required.");

  // Too short
  assert.equal(validateDisplayName("A"), "Name must be at least 2 characters.");

  // Too long
  assert.equal(validateDisplayName("a".repeat(61)), "Name must be 60 characters or less.");

  // Invalid characters
  assert.equal(
    validateDisplayName("Alex<script>"),
    "Name can only contain letters, numbers, spaces, hyphens, and apostrophes."
  );
  assert.equal(
    validateDisplayName("John@Doe"),
    "Name can only contain letters, numbers, spaces, hyphens, and apostrophes."
  );

  // Valid names
  assert.equal(validateDisplayName("Alex"), null);
  assert.equal(validateDisplayName("Mary-Jane O'Connor"), null);
  assert.equal(validateDisplayName("Learner 123"), null);
});

test("onboarding asks at most three questions", () => {
  assert.deepEqual(QUESTION_STEPS.filter((step) => step.required).map((step) => step.id), ["subjects", "primary_goal", "education_level"]);
});

test("each question needs an answer", () => {
  const [subjects, goal, level, completion] = QUESTION_STEPS;
  assert.equal(validateStepAnswer(subjects, { subjects: [], otherSubject: "" }), false);
  assert.equal(validateStepAnswer(subjects, { subjects: ["Math"], otherSubject: "" }), true);
  assert.equal(validateStepAnswer(subjects, { subjects: [], otherSubject: "Economics" }), true);
  assert.equal(validateStepAnswer(goal, { primary_goal: "" }), false);
  assert.equal(validateStepAnswer(goal, { primary_goal: "Pass an exam" }), true);
  assert.equal(validateStepAnswer(level, { education_level: "" }), false);
  assert.equal(validateStepAnswer(level, { education_level: "Intermediate" }), true);
  assert.equal(validateStepAnswer(completion, {}), true);
});

test("onboarding resumes at the first unanswered question", () => {
  assert.equal(firstUnansweredStep({ subjects: [] }), 0);
  assert.equal(firstUnansweredStep({ subjects: ["Math"] }), 1);
  assert.equal(firstUnansweredStep({ subjects: ["Math"], primary_goal: "x" }), 2);
  assert.equal(firstUnansweredStep({ subjects: ["Math"], primary_goal: "x", education_level: "y" }), 2);
});
