import assert from "node:assert/strict";
import test from "node:test";
import { dateKey, daysUntil, describeDays, examTopics, isExam, parseTopics, plannedBefore, planRevision } from "../src/lib/examPlan.js";

const now = new Date(2026, 11, 25, 12, 0); // a Friday
const plan = (options) => planRevision({ startTime: "17:00", minutes: 30, now, ...options });

test("days until an exam are whole calendar days, across clock changes and years", () => {
  assert.equal(daysUntil("2026-12-25", new Date(2026, 11, 25, 23, 59)), 0);
  assert.equal(daysUntil("2027-01-01", now), 7);
  assert.equal(daysUntil("2026-12-24", now), -1);
  assert.equal(daysUntil("2026-11-02", new Date(2026, 9, 24, 1)), 9);
  assert.deepEqual([0, 1, 5, -1, -3].map(describeDays), ["today", "tomorrow", "in 5 days", "yesterday", "3 days ago"]);
});

test("exams are recognised by status or by title", () => {
  assert.equal(isExam({ status: "exam", title: "Finals" }), true);
  assert.equal(isExam({ status: "urgent", title: "Biology exam" }), true);
  assert.equal(isExam({ status: "urgent", title: "Read example essays" }), false);
});

test("only unmastered topics in the exam's subject are suggested", () => {
  const skills = [
    { topic: "Osmosis", subject: "Biology", status: "practice" }, { topic: "Cells", subject: "biology ", status: "strong" },
    { topic: "Forces", subject: "Physics", status: "practice" }, { topic: "Loose gap", subject: "", status: "practice" },
  ];
  assert.deepEqual(examTopics(skills, "Biology"), ["Osmosis"]);
  assert.deepEqual(examTopics(null, "Biology"), []);
});

test("typed topics are tidied and repeats dropped", () => {
  assert.deepEqual(parseTopics(" Cells \n\ncells\nGene  flow "), ["Cells", "Gene flow"]);
  assert.equal(parseTopics(Array.from({ length: 40 }, (_, i) => `T${i}`).join("\n")).length, 20);
});

test("with time to spare, topics come round again and the last day is a mixed review", () => {
  const { sessions, leftOut } = plan({ topics: ["A", "B"], examDate: "2026-12-30" });
  assert.deepEqual(sessions.map((s) => s.title), ["A", "B", "A: practise again", "B: practise again", "Mixed review"]);
  assert.equal(new Set(sessions.map((s) => s.date)).size, 5);
  assert.equal(sessions[0].date, "2026-12-25");
  assert.equal(sessions.at(-1).date, "2026-12-29");
  assert.deepEqual(leftOut, []);
});

test("nothing is planned on or after exam day, or earlier today", () => {
  const late = new Date(2026, 11, 25, 18, 0);
  const { sessions } = plan({ topics: ["A", "B", "C"], examDate: "2026-12-28", now: late });
  assert.ok(sessions.every((s) => s.date > "2026-12-25" && s.date < "2026-12-28"));
  assert.deepEqual(plan({ topics: ["A"], examDate: "2026-12-26", now: late }), { sessions: [], leftOut: ["A"] });
  assert.deepEqual(plan({ topics: ["A"], examDate: "2026-12-25" }), { sessions: [], leftOut: ["A"] });
});

test("two a day at most, one after the other, and topics that don't fit are named", () => {
  const { sessions, leftOut } = plan({ topics: ["A", "B", "C", "D", "E"], examDate: "2026-12-27" });
  assert.deepEqual(sessions.map((s) => `${s.date} ${s.startTime} ${s.title}`), ["2026-12-25 17:00 A", "2026-12-25 17:30 B", "2026-12-26 17:00 C", "2026-12-26 17:30 D"]);
  assert.deepEqual(leftOut, ["E"]);
});

test("sessions move past what's already planned, and never run past midnight", () => {
  const busy = (hour, duration) => [{ id: "x", type: "study", date: new Date(2026, 11, 25, hour, 0), duration }];
  assert.equal(plan({ topics: ["A"], examDate: "2026-12-26", activities: busy(16, 90) }).sessions[0].startTime, "17:30");
  assert.deepEqual(plan({ topics: ["A"], examDate: "2026-12-26", activities: busy(17, 420) }), { sessions: [], leftOut: ["A"] });
});

test("the student's study days are used when there are any before the exam", () => {
  const { sessions } = plan({ topics: ["A", "B"], examDate: "2027-01-08", studyDays: ["Mon", "Wed"] });
  assert.ok(sessions.length >= 2 && sessions.every((s) => [1, 3].includes(new Date(`${s.date}T00:00`).getDay())));
  assert.equal(plan({ topics: ["A"], examDate: "2026-12-26", studyDays: ["Mon"] }).sessions.length, 1);
});

test("no day gets more than two sessions, however long there is", () => {
  for (const days of [1, 2, 3, 5, 9, 30, 200]) {
    for (const count of [1, 2, 7, 20]) {
      const { sessions } = plan({ topics: Array.from({ length: count }, (_, i) => `T${i}`), examDate: dateKey(new Date(2026, 11, 25 + days)) });
      const perDay = Object.values(Object.groupBy(sessions, (s) => s.date)).map((rows) => rows.length);
      assert.ok(Math.max(...perDay) <= 2, `${days} days, ${count} topics`);
      assert.deepEqual(sessions.map((s) => s.date), sessions.map((s) => s.date).sort());
    }
  }
});

test("planned sessions are counted for the right subject and dates", () => {
  const exam = { subject: "Math", due_date: "2026-12-30" };
  const row = (Date_, extra) => ({ Subject: "math", Date: Date_, session_status: "active", ...extra });
  assert.equal(plannedBefore([row("2026-12-26"), row("2026-12-24"), row("2026-12-30"), row("2026-12-27", { Subject: "Art" }), row("2026-12-27", { session_status: "completed" })], exam, now).length, 1);
});
