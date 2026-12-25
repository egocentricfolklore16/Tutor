import assert from "node:assert/strict";
import test from "node:test";
import { summariseProgress } from "../src/lib/progressStats.js";

const now = new Date("2026-12-25T12:00:00");
const planned = (Date_, Duration = 1) => ({ Subject: "Math", Date: Date_, Duration });
const done = (Date_, Duration = 1) => ({ ...planned(Date_, Duration), Subject: "Art", isCompleted: true });

test("a planned session that was missed is not counted as study done", () => {
  const result = summariseProgress([planned("2026-12-20", 2)], now);
  assert.deepEqual([result.completedHours, result.completedSessions, result.studyDays, result.completionRate, result.upcoming], [0, 0, 0, 0, 0]);
});

test("finished sessions make up the totals, days and completion rate", () => {
  const result = summariseProgress([done("2026-12-20T10:00:00Z", 1), done("2026-12-20T15:00:00Z", 0.5), planned("2026-12-28", 1.5)], now);
  assert.deepEqual([result.completedHours, result.completedSessions, result.studyDays, result.completionRate, result.upcoming, result.subjects], [1.5, 2, 1, 50, 1, 2]);
});

test("no sessions, or damaged ones, give zeros", () => {
  assert.equal(summariseProgress([], now).completionRate, 0);
  const result = summariseProgress([{ Duration: "x", Date: null }], now);
  assert.deepEqual([result.plannedHours, result.upcoming, result.topSubjects], [0, 0, [["Uncategorised", 0]]]);
});
