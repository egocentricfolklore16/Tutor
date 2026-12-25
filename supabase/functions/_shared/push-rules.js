// Pure push rules, kept free of Deno APIs so they can be tested with Node.

const PREFERENCE_BY_TYPE = {
  message: "push_messages",
  friend_request: "push_friend_requests",
  friend_request_accepted: "push_friend_accepts",
  group_session_reminder: "group_reminders_enabled",
  planner_reminder: "planner_reminders",
  flashcards_due: "flashcard_reminders",
  weekly_summary: "weekly_summary",
  activity_cheer: "push_activity",
  activity_comment: "push_activity",
  achievement_unlocked: "push_milestones",
  level_up: "push_milestones",
  streak_milestone: "push_milestones",
  streak_freeze_used: "push_milestones",
};

export function preferenceForType(type = "") {
  if (PREFERENCE_BY_TYPE[type]) return PREFERENCE_BY_TYPE[type];
  if (type.startsWith("group_")) return "push_groups";
  if (type.startsWith("forum_")) return "push_forum";
  if (type.startsWith("match_")) return "push_tutoring";
  return null;
}

function minutesInTimezone(date, timezone) {
  const read = (timeZone) => {
    const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(date);
    const value = (type) => Number(parts.find((part) => part.type === type).value);
    return value("hour") * 60 + value("minute");
  };
  try {
    return read(timezone || "UTC");
  } catch {
    return read("UTC");
  }
}

export function isQuietHours(start, end, timezone, now = new Date()) {
  if (!start || !end) return false;
  const toMinutes = (time) => {
    const [hours, minutes] = String(time).split(":").map(Number);
    return hours * 60 + (minutes || 0);
  };
  const from = toMinutes(start);
  const until = toMinutes(end);
  if (!Number.isFinite(from) || !Number.isFinite(until) || from === until) return false;
  const current = minutesInTimezone(now, timezone);
  return from < until ? current >= from && current < until : current >= from || current < until;
}

// Reminders the user scheduled for a specific time still arrive during quiet hours.
const IGNORES_QUIET_HOURS = new Set(["planner_reminder", "group_session_reminder"]);

export function skipReason({ type, preferences, timezone, now }) {
  if (!preferences) return null;
  if (preferences.push_enabled === false) return "push disabled in preferences";
  const key = preferenceForType(type);
  if (key && preferences[key] === false) return `${key} disabled`;
  if (!IGNORES_QUIET_HOURS.has(type) && isQuietHours(preferences.quiet_hours_start, preferences.quiet_hours_end, timezone, now)) {
    return "quiet hours active";
  }
  return null;
}

export function buildPushPayload({ notification, request = {}, preferences, icon }) {
  const row = notification || {};
  const type = row.type || request.type || "general";
  const details = row.payload || {};
  const conversationId = row.conversation_id || details.conversation_id || request.conversationId;
  let body = row.body || request.body || "You have a new update.";
  if (type === "message" && preferences?.show_message_preview === false) body = "Sent you a message";
  if (body.length > 160) body = `${body.slice(0, 157)}...`;
  return {
    title: row.title || request.title || "Hyper Tutor",
    body,
    url: details.url || request.url || (conversationId ? `/community/chat/${conversationId}` : "/notifications"),
    tag: details.tag || request.tag || (row.id ? `notification-${row.id}` : `notification-${Date.now()}`),
    icon: icon || "/icons/icon-192.png",
    notificationId: row.id || null,
  };
}
