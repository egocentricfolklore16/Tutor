import assert from "node:assert/strict";
import test from "node:test";
import { buildSkillMap, countToPractise } from "../src/lib/skillMap.js";
import { isActiveItem, MAIN_NAV, MORE_NAV, PHONE_MORE, PHONE_TABS } from "../src/lib/navigation.js";
import { getPrimarySubject, getSubjectChoices } from "../src/lib/userSubjects.js";

const quiz = (topic, results, created_at = "2026-12-01", prefix = topic) => ({
  created_at,
  answers: results.map((correct, i) => ({ question_id: `${prefix}${i}`, correct })),
  session_quizzes: { title: "Quiz", Study: { Subject: "Biology", Topic: topic } },
});
const card = (repetitions, lapses) => ({ repetitions, lapses, session_flashcards: { Study: { Subject: "Biology", Topic: "Cells" } } });
const status = (input, topic) => buildSkillMap(input).find((skill) => skill.topic === topic)?.status;

test("a topic is judged only after five answers", () => {
  assert.equal(status({ attempts: [quiz("Cells", [true, true, true, true])] }, "Cells"), "new");
  assert.equal(status({ attempts: [quiz("Cells", [true, true, true, true, true])] }, "Cells"), "strong");
});

test("scores of 80% are strong, and under 60% need practice", () => {
  assert.equal(status({ attempts: [quiz("Cells", [true, true, true, true, false])] }, "Cells"), "strong");
  assert.equal(status({ attempts: [quiz("Cells", [true, true, true, false, false])] }, "Cells"), "growing");
  assert.equal(status({ attempts: [quiz("Cells", [true, true, false, false, false])] }, "Cells"), "practice");
});

test("only the newest answer to a question counts, whatever order attempts arrive in", () => {
  const older = quiz("Cells", [true, true, true, true, true], "2026-12-01");
  const newer = quiz("Cells", [false, false, false, false, false], "2026-12-05");
  for (const attempts of [[older, newer], [newer, older]]) {
    const [skill] = buildSkillMap({ attempts });
    assert.deepEqual([skill.correct, skill.checks, skill.status], [0, 5, "practice"]);
  }
});

test("a card counts once it is remembered twice or forgotten, and a new card counts for nothing", () => {
  const [skill] = buildSkillMap({ schedules: [card(2, 0), card(3, 1), card(0, 1), card(1, 0), card(0, 0)] });
  assert.deepEqual([skill.correct, skill.checks], [2, 3]);
  assert.deepEqual(buildSkillMap({ schedules: [card(1, 0)] }), []);
});

test("a weak spot joins its topic, needs practice, and leaves once resolved", () => {
  const attempts = [quiz("Cells", [true, true, true, true, true])];
  const gap = { id: "g1", concept: " cells ", status: "open", evidence: "Mixed up two parts" };
  const skills = buildSkillMap({ attempts, gaps: [gap], ownGaps: ["Osmosis", "osmosis "] });
  assert.equal(skills.length, 2);
  assert.equal(countToPractise(skills), 2);
  assert.equal(skills.find((skill) => skill.key === "osmosis").gaps.length, 1);
  assert.equal(status({ attempts, gaps: [{ ...gap, status: "resolved" }] }, "Cells"), "strong");
});

test("quizzes and cards keep their topic after the session is finished and deleted", () => {
  const added = [{ item_id: "quiz1", subject: "Biology", topic: "Cells" }, { item_id: "card1", subject: "Biology", topic: "Cells" }];
  const attempts = [{ ...quiz("Cells", [true, true, true, true]), quiz_id: "quiz1", session_quizzes: { title: "Quiz", Study: null } }];
  const schedules = [{ flashcard_id: "card1", repetitions: 2, lapses: 0, session_flashcards: { Study: null } }];
  const skills = buildSkillMap({ attempts, schedules, added });
  assert.deepEqual(skills.map(({ topic, subject, correct, checks }) => [topic, subject, correct, checks]), [["Cells", "Biology", 5, 5]]);
});

test("damaged or deleted records are skipped", () => {
  const input = { attempts: [{ answers: null, session_quizzes: null }, { answers: "x", session_quizzes: { title: "T" } }], schedules: [{ repetitions: 2, session_flashcards: null }], gaps: [{ concept: null }], ownGaps: [null, ""] };
  assert.deepEqual(buildSkillMap(input), []);
  assert.deepEqual(buildSkillMap({}), []);
});

test("the menu has at most five main items, and phones can reach everything", () => {
  assert.ok(MAIN_NAV.length <= 5);
  assert.ok(PHONE_TABS.length + 1 <= 5);
  const names = (items) => items.map((item) => item.name).sort();
  assert.deepEqual(names([...PHONE_TABS, ...PHONE_MORE]), names([...MAIN_NAV, ...MORE_NAV]));
});

test("exactly one menu item is active on each page", () => {
  const all = [...MAIN_NAV, ...MORE_NAV];
  for (const [path, name] of [["/", "Dashboard"], ["/dashboard", "Dashboard"], ["/courses/12", "Courses"], ["/progress", "Progress"], ["/community/chat/1", "Community"], ["/FAQ", "Help"]]) {
    assert.deepEqual(all.filter((item) => isActiveItem(item, path)).map((item) => item.name), [name]);
  }
  assert.equal(all.some((item) => isActiveItem(item, "/coursesx")), false);
});

test("every screen gets the same subjects from a profile", () => {
  assert.equal(getPrimarySubject({ settings_subject: " Physics ", subjects: ["Math"] }), "Physics");
  assert.equal(getPrimarySubject({ settings_subject: "", subjects: ["", " Math "] }), "Math");
  assert.equal(getPrimarySubject(null), "");
  assert.deepEqual(getSubjectChoices({ subjects: ["Math", "Math", "Art"] }), ["Math", "Art"]);
  assert.ok(getSubjectChoices({}).length > 3);
});
