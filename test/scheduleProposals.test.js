import assert from "node:assert/strict";
import test from "node:test";
import { applyChange, changeTitle, hasPassed, readChange } from "../supabase/functions/_shared/scheduleChange.ts";
import { buildBlock, buildDeadline, buildMove, buildRepeat, buildSession, rulesNamed, rulesOf, sayDate, sayLength, sayTime } from "../supabase/functions/ai-tutor-chat/propose.ts";
import { savedActionsReply } from "../supabase/functions/ai-tutor-chat/saved.ts";
import { buildSystemPrompt, parseClientState } from "../supabase/functions/ai-tutor-chat/prompt.ts";
import { normalizeActions } from "../src/lib/aiTutor.js";
import { confirmChange, saveProposalStates, withProposals } from "../src/lib/scheduleProposals.js";
import { generateRecurringOccurrences } from "../src/hooks/usePlanner.js";

const ID = "00000000-0000-4000-8000-0000000000c1";
// Friday 25 December 2026, 10:00.
const NOW = { date: "2026-12-25", time: "10:00", weekday: "Friday", offset: "+00:00", timeZone: "UTC" };
const SESSION = { subject: "Biology", topic: "Cells", date: "2026-12-26", start_time: "16:00", duration_hours: 1 };
const ROW = { id: 7, Subject: "Biology", Topic: "Cells", Date: "2026-12-26", Start: "16:00:00", Duration: "1", recurring: "none", reminder_minutes: 30 };

/** A small stand-in for the database: tables of rows, equality filters and unique ids. */
function fakeDb(tables = {}, { fail = false } = {}) {
  const writes = [];
  const from = (name) => {
    const rows = (tables[name] ??= []);
    const filters = [];
    let action = () => rows.filter((row) => filters.every((f) => f(row)));
    let error = fail ? { message: "offline" } : null;
    let one = false;
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (key, value) => (filters.push((row) => row[key] === value), q),
      in: (key, values) => (filters.push((row) => values.includes(row[key])), q),
      contains: (key, json) => (filters.push((row) => row[key]?.some((item) => item.id === JSON.parse(json)[0].id)), q),
      single: () => ((one = true), q), maybeSingle: () => ((one = true), q),
      insert: (row) => {
        action = () => {
          if (row.id && rows.some((r) => r.id === row.id)) { error = { code: "23505" }; return []; }
          const saved = { id: rows.length + 100, ...row };
          rows.push(saved); writes.push(["insert", name, row]);
          return [saved];
        };
        return q;
      },
      update: (values) => {
        action = () => rows.filter((row) => filters.every((f) => f(row))).map((row) => { writes.push(["update", name, values]); return Object.assign(row, values); });
        return q;
      },
      then: (resolve, reject) => Promise.resolve().then(() => {
        if (error) return { data: null, error };
        const data = action();
        return { data: error ? null : one ? data[0] ?? null : data, error };
      }).then(resolve, reject),
    };
    return q;
  };
  return { from, tables, writes };
}

test("dates, times and lengths are written for a student", () => {
  assert.equal(sayDate("2026-12-26", NOW.date), "Saturday 26 December");
  assert.equal(sayDate("2027-01-02", NOW.date), "Saturday 2 January 2027");
  assert.deepEqual(["00:05", "12:00", "16:30"].map(sayTime), ["12:05 AM", "12:00 PM", "4:30 PM"]);
  assert.deepEqual([0.25, 1, 1.5, 2].map(sayLength), ["15 minutes", "1 hour", "1 hour 30 minutes", "2 hours"]);
});

test("a session is proposed with checked values", () => {
  const change = buildSession({ ...SESSION, importance: "URGENT!!", reminder_minutes: -4 }, NOW, ID);
  assert.equal(change.summary, "Biology: Cells");
  assert.equal(change.detail, "Saturday 26 December, 4:00 PM, 1 hour");
  assert.equal(change.state, "waiting");
  assert.equal(change.values.importance, "Medium");
  assert.equal(change.values.reminder, 15);
  assert.match(buildSession({ ...SESSION, topic: "" }, NOW, ID).error, /^MISSING_SUBJECT/);
  assert.match(buildSession({ ...SESSION, date: "2026-12-24" }, NOW, ID).error, /^DATE_IN_PAST/);
});

test("confirming a session twice adds it once", async () => {
  const db = fakeDb();
  const change = buildSession(SESSION, NOW, ID);
  await applyChange(db, "u1", change);
  await applyChange(db, "u1", change);
  assert.equal(db.tables.Study.length, 1);
  assert.equal(db.tables.Study[0].user_id, "u1");
  assert.equal(db.tables.Study[0].session_status, "active");
});

test("a move shows the old and new time and changes only what differs", async () => {
  const change = buildMove({ new_start_time: "18:00" }, ROW, NOW, ID);
  assert.equal(change.detail, "From Saturday 26 December, 4:00 PM, 1 hour to Saturday 26 December, 6:00 PM, 1 hour");
  assert.deepEqual(change.values, { start: "18:00" });
  const db = fakeDb({ Study: [{ ...ROW, user_id: "u1" }] });
  await applyChange(db, "u1", change);
  assert.deepEqual(db.writes, [["update", "Study", { Start: "18:00" }]]);
  assert.deepEqual(await applyChange(db, "someone-else", change), { problem: "gone" });
});

test("a move into the past, or to the same time, is refused", () => {
  assert.match(buildMove({ new_date: "2026-12-20" }, ROW, NOW, ID).error, /^DATE_IN_PAST/);
  assert.match(buildMove({ new_date: "2026-12-25" }, { ...ROW, Start: "09:00:00" }, NOW, ID).error, /^TIME_IN_PAST/);
  assert.match(buildMove({ new_start_time: "18:00" }, { ...ROW, Date: "2026-12-20" }, NOW, ID).error, /^DATE_IN_PAST/);
  assert.match(buildMove({ new_start_time: "16:00" }, ROW, NOW, ID).error, /^NOTHING_TO_CHANGE/);
  assert.match(buildMove({}, ROW, NOW, ID).error, /^NOTHING_TO_CHANGE/);
  const longer = buildMove({ new_duration_hours: 2 }, { ...ROW, Date: "2026-12-20" }, NOW, ID);
  assert.deepEqual([longer.values, longer.when], [{ hours: 2 }, null]);
});

test("a weekly repeat appears in the planner from the week after", async () => {
  const change = buildRepeat({ recurring: "weekly" }, ROW, [], NOW, ID);
  assert.equal(change.detail, "Every Saturday, 4:00 PM, 1 hour");
  const db = fakeDb({ Study: [{ ...ROW, user_id: "u1" }] });
  await applyChange(db, "u1", change);
  await applyChange(db, "u1", change);
  assert.equal(db.tables.recurring_sessions.length, 1);
  // The reminder function reads these two fields.
  assert.deepEqual([db.tables.Study[0].recurring, db.tables.Study[0].recurring_day], ["weekly", 6]);
  const shown = generateRecurringOccurrences(db.tables.recurring_sessions[0], "2026-12-25T00:00:00", "2027-01-10T00:00:00");
  assert.deepEqual(shown.map((item) => item.id.slice(-10)), ["2027-01-02", "2027-01-09"]);
  assert.deepEqual([shown[0].title, shown[0].subject, shown[0].startTime, shown[0].duration], ["Cells", "Biology", "16:00", 60]);
});

test("changing or stopping a repeat replaces the old one", async () => {
  const old = { id: "r1", user_id: "u1", title: "Cells", subject: "Biology", is_active: true };
  const other = { id: "r2", user_id: "u1", title: "Waves", subject: "Physics", is_active: true };
  const db = fakeDb({ Study: [{ ...ROW, user_id: "u1", recurring: "weekly" }], recurring_sessions: [old, other] });
  const mine = rulesOf(ROW, [old, other]);
  assert.deepEqual(mine, [old]);
  await applyChange(db, "u1", buildRepeat({ recurring: "daily" }, ROW, mine, NOW, ID));
  assert.deepEqual(db.tables.recurring_sessions.map((r) => r.is_active), [false, true, true]);
  await applyChange(db, "u1", buildRepeat({ recurring: "none" }, ROW, rulesOf(ROW, db.tables.recurring_sessions.filter((r) => r.is_active)), NOW, ID));
  assert.deepEqual(db.tables.recurring_sessions.map((r) => r.is_active), [false, true, false]);
  assert.equal(db.tables.Study[0].recurring, "none");
  assert.match(buildRepeat({ recurring: "none" }, ROW, [], NOW, ID).error, /^NOT_REPEATING/);
});

test("a repeat can be stopped after its first session is finished", async () => {
  const rule = { id: "r1", user_id: "u1", title: "Cells", subject: "Biology", is_active: true };
  const found = rulesNamed([rule, { id: "r2", title: "Waves", subject: "Physics" }], "biology", "");
  assert.deepEqual(found, [rule]);
  assert.deepEqual(rulesNamed([rule], "", ""), []);
  const change = buildRepeat({ recurring: "none" }, null, found, NOW, ID);
  assert.equal(change.summary, "Biology: Cells");
  const db = fakeDb({ recurring_sessions: [rule] });
  assert.equal((await applyChange(db, "u1", change)).problem, undefined);
  assert.equal(rule.is_active, false);
});

test("a deadline without a subject can be saved", async () => {
  const change = buildDeadline({ title: "Essay", due_date: "2026-12-30", priority: "exam" }, NOW, ID);
  assert.equal(change.detail, "Due Wednesday 30 December");
  const db = fakeDb();
  await applyChange(db, "u1", change);
  await applyChange(db, "u1", change);
  assert.equal(db.tables.deadlines.length, 1);
  assert.deepEqual([db.tables.deadlines[0].subject, db.tables.deadlines[0].status], ["", "medium"]);
  assert.match(buildDeadline({ title: "Essay", due_date: "2026-12-01" }, NOW, ID).error, /^DATE_IN_PAST/);
  assert.match(buildDeadline({ due_date: "2026-12-30" }, NOW, ID).error, /^MISSING_TITLE/);
});

test("blocked time has to end after it starts and lie ahead", async () => {
  const change = buildBlock({ date: "2026-12-25", start_time: "09:30", end_time: "11:00", purpose: "Football" }, NOW, ID);
  assert.equal(change.detail, "Friday 25 December, 9:30 AM to 11:00 AM");
  const db = fakeDb();
  await applyChange(db, "u1", change);
  assert.deepEqual(db.writes[0][2], { id: ID, user_id: "u1", block_date: "2026-12-25", start_time: "09:30", end_time: "11:00", purpose: "Football" });
  assert.match(buildBlock({ date: "2026-12-25", start_time: "08:00", end_time: "09:00" }, NOW, ID).error, /^DATE_IN_PAST/);
  assert.match(buildBlock({ date: "2026-12-26", start_time: "22:00", end_time: "06:00" }, NOW, ID).error, /^INVALID_TIME/);
});

test("extra fields in a proposal never reach the database", async () => {
  const change = { ...buildDeadline({ title: "Essay", due_date: "2026-12-30" }, NOW, ID) };
  change.values = { ...change.values, user_id: "victim", gems: 999 };
  const db = fakeDb();
  await applyChange(db, "u1", change);
  assert.deepEqual(Object.keys(db.writes[0][2]).sort(), ["due_date", "id", "reminder_minutes", "status", "subject", "title", "user_id"]);
  assert.equal(db.writes[0][2].user_id, "u1");
});

test("confirming too late, or while offline, says so and saves nothing", async () => {
  const change = buildSession(SESSION, NOW, ID);
  assert.equal(hasPassed(change, "2026-12-26", "15:59"), false);
  assert.equal(hasPassed(change, "2026-12-26", "16:01"), true);
  const db = fakeDb();
  assert.equal(await confirmChange(change, "u1", { db, now: new Date(2026, 11, 26, 17, 0) }), "passed");
  assert.equal(db.writes.length, 0);
  const quiet = console.error;
  console.error = () => {};
  assert.equal(await confirmChange(change, "u1", { db: fakeDb({}, { fail: true }), now: new Date(2026, 11, 25, 10, 0) }), "failed");
  console.error = quiet;
  assert.equal(await confirmChange(change, "u1", { db, now: new Date(2026, 11, 25, 10, 0) }), null);
  assert.equal(db.tables.Study.length, 1);
});

test("a saved proposal is read back; a broken one is dropped", () => {
  const change = buildSession(SESSION, NOW, ID);
  const [action] = normalizeActions([{ tool: "propose_change", ...change, state: "confirmed" }]);
  assert.equal(action.type, "proposal");
  assert.equal(action.data.change.state, "confirmed");
  assert.equal(changeTitle(action.data.change), "Study session added");
  assert.deepEqual(normalizeActions([{ tool: "propose_change", id: ID, kind: "drop_table", summary: "x", values: {} }]), []);
  assert.equal(readChange({ ...change, kind: "move", target: null }), null);
  assert.equal(readChange({ ...change, state: "odd" }).state, "waiting");
});

test("answers are kept in the chat, next to its other actions", async () => {
  const change = buildSession(SESSION, NOW, ID);
  const stored = [{ tool: "create_note", summary: "Note saved: x" }, { tool: "propose_change", ...change }];
  const db = fakeDb({ ai_messages: [{ id: "m1", conversation_id: "c1", actions: stored }] });
  await saveProposalStates("c1", { [ID]: "confirmed" }, db);
  assert.equal(db.tables.ai_messages[0].actions[1].state, "confirmed");
  assert.deepEqual(db.tables.ai_messages[0].actions[0], stored[0]);
  await saveProposalStates(null, { [ID]: "declined" }, db);
  assert.equal(db.tables.ai_messages[0].actions[1].state, "confirmed");

  const messages = [{ id: "a", actions: [] }, { id: "b", actions: normalizeActions(stored) }];
  const next = withProposals(messages, { [ID]: { state: "declined" } });
  assert.equal(next[0], messages[0]);
  assert.equal(next[1].actions[1].data.change.state, "declined");
  assert.equal(messages[1].actions[1].data.change.state, "waiting");
});

test("a failed closing message never claims a proposal is saved", () => {
  const proposal = { tool: "propose_change", summary: "Biology: Cells" };
  assert.match(savedActionsReply([proposal]), /^Please check the change below\. Nothing goes on your schedule until you tap Confirm\.$/);
  assert.match(savedActionsReply([proposal, proposal]), /the 2 changes below/);
  assert.match(savedActionsReply([{ tool: "create_note", summary: "Note saved: x" }, proposal]), /^All done\. Note saved: x\.\n\nPlease check/);
});

test("the tutor only hears about Confirm when the app has the button", () => {
  const input = { profile: null, session: null, clientState: parseClientState({}), now: NOW };
  const old = buildSystemPrompt(input);
  const current = buildSystemPrompt({ ...input, canConfirm: true });
  assert.doesNotMatch(old, /tap Confirm/);
  assert.match(old, /"Scheduled Biology/);
  assert.match(current, /nothing is saved until they tap Confirm/);
  assert.doesNotMatch(current, /"Scheduled Biology/);
});
