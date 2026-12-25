import test from "node:test";
import assert from "node:assert/strict";
import {
  describeNotification,
  groupNotificationsByDay,
  insertNotification,
  mergeNotifications,
  safeNotificationUrl,
  shouldShowToast,
} from "../src/lib/notificationContent.js";

test("rows from before the upgrade still get wording and a link", () => {
  const result = describeNotification({ type: "group_join_approved", payload: null }, null);
  assert.equal(result.title, "You're in!");
  assert.equal(result.url, "/community/groups");
  assert.match(describeNotification({ type: "forum_answer", payload: { post_id: "p1", title: "Why?" } }, { full_name: "Ada" }).body, /Ada answered "Why\?"/);
});

test("text from the database wins over the fallback", () => {
  const result = describeNotification({ type: "message", title: "Calc", body: "Ada: hi", payload: { url: "/community/chat/c1" } });
  assert.deepEqual([result.title, result.body, result.url, result.category], ["Calc", "Ada: hi", "/community/chat/c1", "messages"]);
});

test("links that leave the app are ignored", () => {
  assert.equal(safeNotificationUrl("https://evil.example"), null);
  assert.equal(safeNotificationUrl("//evil.example"), null);
  assert.equal(safeNotificationUrl("/\\evil.example"), null);
  assert.equal(safeNotificationUrl("/Planner"), "/Planner");
});

test("a reminder raised by both the browser and the server is listed once", () => {
  const rows = [{ id: "1", payload: { tag: "s1-30" }, created_at: "2027-01-01T10:00:00Z" }];
  const local = [
    { id: "a", tag: "s1-30", createdAt: "2027-01-01T10:00:01Z" },
    { id: "b", tag: "s1-15", createdAt: "2027-01-01T10:15:00Z" },
  ];
  assert.deepEqual(mergeNotifications(rows, local).map((item) => item.id), ["local:b", "1"]);
});

test("a new chat notification replaces the unread one for the same chat", () => {
  const message = (id, chat, is_read = false) => ({ id, type: "message", is_read, payload: { conversation_id: chat } });
  const rows = [message("1", "c1"), message("2", "c2"), message("3", "c1", true)];
  assert.deepEqual(insertNotification(rows, message("4", "c1")).map((row) => row.id), ["4", "2", "3"]);
  assert.equal(insertNotification(rows, rows[0]), rows);
});

test("notifications are grouped by day in order", () => {
  const now = new Date(2027, 0, 2, 12);
  const items = [{ created_at: new Date(2027, 0, 2, 9) }, { created_at: new Date(2027, 0, 1, 9) }, { created_at: new Date(2027, 0, 1, 8) }];
  assert.deepEqual(groupNotificationsByDay(items, now).map((group) => [group.label, group.items.length]), [["Today", 1], ["Yesterday", 2]]);
});

test("pop-ups respect the open chat and focused study", () => {
  const message = { type: "message", payload: { conversation_id: "c1" } };
  assert.equal(shouldShowToast(message, "/Community/chat/c1"), false);
  assert.equal(shouldShowToast(message, "/community/chat/c2"), true);
  assert.equal(shouldShowToast(message, "/courses/5"), false);
  assert.equal(shouldShowToast({ type: "group_session_reminder" }, "/courses/5"), true);
});
