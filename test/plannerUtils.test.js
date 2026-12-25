import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getNextHalfHour,
  formatTimeSlot,
  addMinutesToTime,
  findPlannerConflicts,
  resolvePlannerTarget,
  generateRecurrencePreview,
  suggestNextFreeSlot,
  getPlannerDefaults,
  getStudySessionDefaults,
  getFailedPlannerQueries, getDefaultSlot } from '../src/lib/plannerUtils.js';
import { plannerActivitySchema } from '../src/lib/plannerSchema.js';

test('getNextHalfHour rounds date to next 30-minute boundary', () => {
  const d = new Date('2025-05-24T14:15:00');
  const result = getNextHalfHour(d);
  assert.equal(result, '14:30');

  const d2 = new Date('2025-05-24T14:45:00');
  const result2 = getNextHalfHour(d2);
  assert.equal(result2, '15:00');
});

test('formatTimeSlot converts 24h string to 12h AM/PM format', () => {
  assert.equal(formatTimeSlot('14:30'), '2:30 PM');
  assert.equal(formatTimeSlot('09:05'), '9:05 AM');
  assert.equal(formatTimeSlot('00:00'), '12:00 AM');
  assert.equal(formatTimeSlot('12:00'), '12:00 PM');
});

test('getFailedPlannerQueries identifies every failed planner section without hiding partial failures', () => {
  assert.deepEqual(
    getFailedPlannerQueries([
      { label: 'study sessions', error: null },
      { label: 'deadlines', error: new Error('schema missing') },
      { label: 'protected time', error: null },
      { label: 'recurring sessions', error: new Error('permission denied') },
    ]),
    ['deadlines', 'recurring sessions']
  );
  assert.deepEqual(getFailedPlannerQueries([{ label: 'study sessions', error: null }]), []);
});

test('generateRecurrencePreview computes correct summary and next dates', () => {
  const preview = generateRecurrencePreview({
    startDate: '2025-05-26', // Mon
    frequency: 'weekly',
    interval: 1,
    daysOfWeek: [1, 3, 5], // Mon, Wed, Fri
    endsMode: 'never',
  });

  assert.equal(preview.summary, 'Repeats every Mon, Wed, Fri');
  assert.equal(preview.previewDates.length, 3);
});

test('suggestNextFreeSlot shifts candidate time past conflicts', () => {
  const start = new Date('2025-05-24T14:00:00Z');
  const conflicts = [
    {
      start_at: '2025-05-24T14:00:00Z',
      end_at: '2025-05-24T14:45:00Z',
    },
  ];

  const suggested = suggestNextFreeSlot(start, 45, conflicts);
  assert.ok(suggested.suggestedStart > start);
});

test('getPlannerDefaults derives default startTime from preferredTime', () => {
  assert.equal(getPlannerDefaults('Morning').startTime, '09:00');
  assert.equal(getPlannerDefaults('Afternoon').startTime, '14:00');
  assert.equal(getPlannerDefaults('Evening').startTime, '19:00');
});

test('getPlannerDefaults falls back safely for Flexible, null, undefined, or unknown preferredTime', () => {
  const flexibleDefault = getPlannerDefaults('Flexible');
  const nullDefault = getPlannerDefaults(null);
  const undefinedDefault = getPlannerDefaults(undefined);
  const unknownDefault = getPlannerDefaults('Midnight');

  assert.ok(flexibleDefault.startTime.includes(':'));
  assert.ok(nullDefault.startTime.includes(':'));
  assert.ok(undefinedDefault.startTime.includes(':'));
  assert.ok(unknownDefault.startTime.includes(':'));
});

test('getStudySessionDefaults extracts subject and focus time from profile', () => {
  const profile = {
    settings_subject: 'Computer science',
    preferred_time: 'Evening',
  };
  const defaults = getStudySessionDefaults(profile);
  assert.equal(defaults.subject, 'Computer science');
  assert.equal(defaults.time, '19:00');
  assert.ok(defaults.date.match(/^\d{4}-\d{2}-\d{2}$/));
});

test('getStudySessionDefaults falls back to first element in subjects array if settings_subject is missing', () => {
  const profile = {
    subjects: ['Languages', 'Math'],
    preferred_time: 'Morning',
  };
  const defaults = getStudySessionDefaults(profile);
  assert.equal(defaults.subject, 'Languages');
  assert.equal(defaults.time, '09:00');
});

test('getStudySessionDefaults falls back safely when profile is null, empty, or undefined', () => {
  const nullDefaults = getStudySessionDefaults(null);
  const emptyDefaults = getStudySessionDefaults({});
  assert.equal(nullDefaults.subject, '');
  assert.ok(nullDefaults.time.includes(':'));
  assert.equal(emptyDefaults.subject, '');
  assert.ok(emptyDefaults.time.includes(':'));
});

test('plannerActivitySchema validates valid payload and rejects invalid duration', () => {
  const validPayload = {
    type: 'study',
    title: '  Taxation Revision  ',
    date: '2025-05-24',
    startTime: '14:30',
    duration_minutes: 45,
    priority: 'important',
    recurring_frequency: 'none',
  };

  const parsed = plannerActivitySchema.safeParse(validPayload);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.title, 'Taxation Revision');
  }

  const invalidPayload = {
    ...validPayload,
    duration_minutes: 2, // Below min 5
  };

  const invalidParsed = plannerActivitySchema.safeParse(invalidPayload);
  assert.equal(invalidParsed.success, false);
});

test("planner items resolve to the table and full row id they are stored under", () => {
  const rule = "3f2b8c1e-1111-4222-8333-944455566677";
  assert.deepEqual(resolvePlannerTarget(`rec-${rule}-2026-01-31`, "study"), { id: rule, type: "recurring_session", table: "recurring_sessions" });
  assert.equal(resolvePlannerTarget(rule, "time_block").table, "time_blocks");
  assert.equal(resolvePlannerTarget(rule, "deadline").table, "deadlines");
  assert.deepEqual(resolvePlannerTarget(42), { id: 42, type: "study", table: "Study" });
});

test("addMinutesToTime returns 24-hour times and refuses to cross midnight", () => {
  assert.equal(addMinutesToTime("09:30", 45), "10:15");
  assert.equal(addMinutesToTime("22:00", 60), "23:00");
  assert.equal(addMinutesToTime("23:30", 30), "");
});

test("findPlannerConflicts lists overlaps but not the edited item, deadlines or finished sessions", () => {
  const at = (hours, minutes = 0) => new Date(2026, 0, 31, hours, minutes);
  const rule = "3f2b8c1e-1111-4222-8333-944455566677";
  const items = [
    { id: 1, type: "study", title: "Law", date: at(9), duration: 60 },
    { id: 2, type: "study", title: "Done", date: at(9), duration: 60, status: "completed" },
    { id: "d", type: "deadline", title: "Essay", date: at(9), duration: 60 },
    { id: `rec-${rule}-2026-01-31`, type: "recurring_session", title: "Daily", date: at(9, 30), duration: 30 },
  ];
  const titles = (start, minutes, exclude) => findPlannerConflicts(items, start, minutes, exclude).map((item) => item.title);
  assert.deepEqual(titles(at(9, 45), 30), ["Law", "Daily"]);
  assert.deepEqual(titles(at(9, 45), 30, 1), ["Daily"]);
  assert.deepEqual(titles(at(9, 45), 30, `rec-${rule}-2026-02-01`), ["Law"]);
  assert.deepEqual(titles(at(10), 30), []);
  assert.deepEqual(titles(null, 30), []);
});

test("a new activity never opens on a start time that has passed", () => {
  const now = new Date(2026, 11, 25, 18, 29, 40);
  assert.deepEqual(getDefaultSlot(undefined, "16:00", now), { date: "2026-12-25", startTime: "18:30" });
  assert.deepEqual(getDefaultSlot(new Date(now), "16:00", now), { date: "2026-12-25", startTime: "18:30" });
  assert.deepEqual(getDefaultSlot(undefined, "20:00", now), { date: "2026-12-25", startTime: "20:00" });
  assert.deepEqual(getDefaultSlot(new Date(2026, 11, 27), "16:00", now), { date: "2026-12-27", startTime: "16:00" });
  assert.deepEqual(getDefaultSlot(new Date(2026, 11, 27, 7, 30), "16:00", now), { date: "2026-12-27", startTime: "07:30" });
  assert.deepEqual(getDefaultSlot(undefined, "09:00", new Date(2026, 11, 25, 23, 50)), { date: "2026-12-26", startTime: "00:00" });
});
