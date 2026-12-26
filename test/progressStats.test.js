import assert from "node:assert/strict";
import test from "node:test";
import { formatStudyTime, hoursThisWeek, summariseProgress } from "../src/lib/progressStats.js";
import { sumWeeklyXp } from "../src/features/gamification/utils/levelCurve.js";

const now = new Date(2026, 11, 26, 12); // A Saturday
const planned = (Date_, extra = {}) => ({ Subject: "Math", Date: Date_, Duration: 1, ...extra });
const done = (Date_, Duration = 1, Subject = "Art") => ({ Subject, Date: Date_, Duration, isCompleted: true });

test("a planned session that was missed is not counted as study done", () => {
  const result = summariseProgress([planned("2026-12-20", { Duration: 2 })], { now });
  assert.deepEqual([result.hoursStudied, result.finished, result.studyDays, result.planRate, result.unfinished, result.upcoming], [0, 0, 0, 0, 1, 0]);
  assert.deepEqual(result.subjects, []);
});

test("upcoming sessions, today's included, don't lower the plan rate", () => {
  const result = summariseProgress([done("2026-12-24"), planned("2026-12-26"), planned("2026-12-28")], { now });
  assert.deepEqual([result.planRate, result.upcoming, result.unfinished], [100, 2, 0]);
});

test("a session ticked off in the planner is kept, but adds no study time", () => {
  const result = summariseProgress([planned("2026-12-20", { completed: true }), planned("2026-12-21")], { now });
  assert.deepEqual([result.planRate, result.unfinished, result.hoursStudied, result.finished], [50, 1, 0, 0]);
});

test("a period counts only its own days and compares them with the days before", () => {
  const sessions = [done("2026-12-26"), done("2026-12-20", 0.5), done("2026-12-19", 2), done("2026-12-13", 1), done("2026-12-12", 9), planned("2026-12-19")];
  const result = summariseProgress(sessions, { days: 7, now });
  assert.deepEqual([result.hoursStudied, result.previousHours, result.finished, result.studyDays, result.unfinished], [1.5, 3, 2, 2, 0]);
});

test("the same subject written differently is one subject, and the rest are grouped", () => {
  const sessions = [done("2026-12-20", 1, "Maths"), done("2026-12-21", 2, " maths "), ...["A", "B", "C", "D", "E", "F"].map((name) => done("2026-12-22", 0.5, name))];
  const result = summariseProgress(sessions, { now });
  assert.deepEqual(result.subjects[0], { name: "Maths", hours: 3, sessions: 2 });
  assert.equal(result.subjects.length, 5);
  assert.deepEqual(result.otherSubjects, { count: 2, hours: 1 });
  assert.equal(result.subjectCount, 7);
});

test("no sessions, or damaged ones, give zeros", () => {
  assert.equal(summariseProgress([], { now }).planRate, null);
  const result = summariseProgress([{ Duration: "x", Date: null }], { now });
  assert.deepEqual([result.hoursStudied, result.upcoming, result.unfinished], [0, 0, 0]);
});

test("the week starts on Sunday", () => {
  assert.equal(hoursThisWeek([done("2026-12-20", 1), done("2026-12-19", 5), done("2026-12-26", 0.5), planned("2026-12-21")], now), 1.5);
});

test("study time reads as hours and minutes", () => {
  assert.deepEqual([0, 0.75, 1, 1.75, 1.999, null].map(formatStudyTime), ["0m", "45m", "1h", "1h 45m", "2h", "0m"]);
});

test("weekly XP adds sessions, quests and other rewards", () => {
  assert.equal(sumWeeklyXp([{ xp: 50 }, { xp: null }], [{ xp: 25 }], []), 75);
  assert.equal(sumWeeklyXp(null, undefined), 0);
});
