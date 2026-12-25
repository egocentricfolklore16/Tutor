import test from "node:test";
import assert from "node:assert/strict";
import { buildPushPayload, isQuietHours, preferenceForType, skipReason } from "../supabase/functions/_shared/push-rules.js";

test("quiet hours use the user's own timezone", () => {
  const now = new Date("2027-01-05T21:30:00Z");
  assert.equal(isQuietHours("22:00", "07:00", "Africa/Lagos", now), true);
  assert.equal(isQuietHours("22:00", "07:00", "UTC", now), false);
  assert.equal(isQuietHours("22:00", "07:00", "Not/AZone", now), false);
  assert.equal(isQuietHours("", "", "UTC", now), false);
});

test("each notification type follows its own preference", () => {
  assert.equal(preferenceForType("group_session_live"), "push_groups");
  assert.equal(preferenceForType("group_session_reminder"), "group_reminders_enabled");
  assert.equal(preferenceForType("forum_answer"), "push_forum");
  assert.equal(preferenceForType("payment_success"), null);
  assert.equal(skipReason({ type: "forum_answer", preferences: { push_forum: false } }), "push_forum disabled");
  assert.equal(skipReason({ type: "message", preferences: { push_forum: false } }), null);
  assert.equal(skipReason({ type: "payment_success", preferences: { push_enabled: false } }), "push disabled in preferences");
});

test("reminders set for a time ignore quiet hours", () => {
  const options = { preferences: { quiet_hours_start: "22:00", quiet_hours_end: "07:00" }, timezone: "UTC", now: new Date("2027-01-05T23:00:00Z") };
  assert.equal(skipReason({ type: "planner_reminder", ...options }), null);
  assert.equal(skipReason({ type: "activity_cheer", ...options }), "quiet hours active");
});

test("push payload hides message text when previews are off", () => {
  const notification = { id: "n1", type: "message", title: "Ada", body: "secret", payload: { url: "/community/chat/c1", tag: "chat-c1" } };
  const payload = buildPushPayload({ notification, preferences: { show_message_preview: false } });
  assert.equal(payload.body, "Sent you a message");
  assert.equal(payload.url, "/community/chat/c1");
  assert.equal(payload.tag, "chat-c1");
});
