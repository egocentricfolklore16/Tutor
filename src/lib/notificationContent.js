import { formatDateSectionLabel } from "./communityChat.js";

// Wording for rows created before the database started filling in title and body.
const LEGACY_CONTENT = {
  friend_request: (name) => ["New friend request", `${name} wants to be friends`, "/community/friends"],
  friend_request_accepted: (name) => ["Friend request accepted", `${name} accepted your friend request`, "/community/friends"],
  group_join_request: (name) => ["New join request", `${name} wants to join your study group`, "/community/groups"],
  group_join_approved: () => ["You're in!", "Your request to join a study group was approved", "/community/groups"],
  group_study_session_scheduled: (name, p) => ["New group session", `${name} scheduled ${p.title ? `"${p.title}"` : "a study session"}`, "/community/groups"],
  forum_answer: (name, p) => ["New answer", `${name} answered ${p.title ? `"${p.title}"` : "your question"}`, p.post_id ? `/community/help/${p.post_id}` : "/community/help"],
  forum_answer_accepted: (name, p) => ["Your answer was accepted", `${name} accepted your answer${p.title ? ` to "${p.title}"` : ""}`, p.post_id ? `/community/help/${p.post_id}` : "/community/help"],
  match_request: (name, p) => ["New tutoring request", `${name} would like help with ${p.subject || "a subject"}${p.topic ? ` (${p.topic})` : ""}`, "/community/tutors"],
  match_accepted: (name, p) => ["Tutoring request accepted", `${name} accepted your request${p.subject ? ` for ${p.subject}` : ""}`, p.conversation_id ? `/community/chat/${p.conversation_id}` : "/community/tutors"],
  match_declined: (name, p) => ["Tutoring request declined", `${name} can't help${p.subject ? ` with ${p.subject}` : ""} right now`, "/community/tutors"],
  match_completed: (name, p) => ["Tutoring session completed", `${name} completed your session${p.rating ? ` and rated it ${p.rating}/5` : ""}`, "/community/tutors"],
  achievement_unlocked: (_name, p) => ["Achievement unlocked", `${p.title || "New badge"}${p.xp_reward ? ` (+${p.xp_reward} XP)` : ""}`, "/achievements"],
  message: (name, p) => [name, "Sent you a message", p.conversation_id ? `/community/chat/${p.conversation_id}` : "/community/chat"],
};

/** Only links inside the app are followed. */
export function safeNotificationUrl(url) {
  return typeof url === "string" && /^\/(?![/\\])/.test(url) ? url : null;
}

export function getNotificationCategory(type = "") {
  if (type === "message") return "messages";
  if (type.startsWith("friend_")) return "friends";
  if (type === "group_session_reminder" || type === "planner_reminder" || type === "flashcards_due" || type === "session_reminder" || type === "deadlineReminders" || type === "studyReminders") return "reminders";
  if (type.startsWith("group_")) return "groups";
  if (type.startsWith("forum_")) return "forum";
  if (type.startsWith("match_")) return "tutoring";
  if (type.startsWith("activity_")) return "activity";
  if (/^(achievement|level|streak|weekly)/.test(type)) return "progress";
  return "general";
}

export function describeNotification(item, actor) {
  const payload = item.payload || {};
  const name = actor?.full_name || actor?.username || "Someone";
  const [title, body, url] = LEGACY_CONTENT[item.type]?.(name, payload) || ["Hyper Tutor", payload.message || "You have a new update.", null];
  return {
    title: item.title || title,
    body: item.body || body,
    url: safeNotificationUrl(payload.url) || safeNotificationUrl(url),
    category: getNotificationCategory(item.type),
  };
}

export function fromLocalNotification(item) {
  return {
    id: `local:${item.id}`,
    localId: item.id,
    type: item.type,
    title: item.title,
    body: item.body,
    payload: { url: item.url, tag: item.tag },
    is_read: Boolean(item.read),
    created_at: item.createdAt,
  };
}

/** Combine server and in-browser notifications. A reminder both of them raised is shown once. */
export function mergeNotifications(rows, localItems) {
  const serverTags = new Set(rows.map((row) => row.payload?.tag).filter(Boolean));
  const local = localItems.map(fromLocalNotification).filter((item) => !item.payload.tag || !serverTags.has(item.payload.tag));
  return [...rows, ...local].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

/** Add a live row. The database keeps one unread notification per chat, so a newer one replaces it. */
export function insertNotification(rows, next) {
  if (rows.some((row) => row.id === next.id)) return rows;
  const conversationId = next.type === "message" ? next.payload?.conversation_id : null;
  const kept = conversationId
    ? rows.filter((row) => row.type !== "message" || row.is_read || row.payload?.conversation_id !== conversationId)
    : rows;
  return [next, ...kept];
}

export function groupNotificationsByDay(items, now = new Date()) {
  const groups = [];
  for (const item of items) {
    const label = formatDateSectionLabel(item.created_at, now);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

/** Live pop-ups stay out of the way of the chat they are about and of focused study. */
export function shouldShowToast(notification, pathname) {
  const path = pathname.toLowerCase();
  if (path === "/notifications" || notification.type === "level_up") return false;
  const conversationId = notification.payload?.conversation_id;
  if (notification.type === "message" && conversationId && path.endsWith(`/chat/${conversationId}`)) return false;
  const isStudying = path.startsWith("/courses/") || path.startsWith("/community/rooms/") || path.startsWith("/review");
  return !isStudying || getNotificationCategory(notification.type) === "reminders" || notification.type === "group_session_live";
}
