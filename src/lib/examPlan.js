// Exam dates and the revision plan before them. No database calls, so it can be unit-tested.
import { isPreferredStudyDay } from "./studyDays.js";
import { addMinutesToTime, findPlannerConflicts } from "./plannerUtils.js";

/** Exams are rows in `deadlines` with this status, so they need no table of their own. */
export const EXAM_STATUS = "exam";
export const MAX_TOPICS = 20;
const PER_DAY = 2;

const pad = (value) => String(value).padStart(2, "0");
const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
export const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The tutor adds exams as ordinary deadlines, so a title that says "exam" counts too. */
export const isExam = (deadline) => deadline?.status === EXAM_STATUS || /\bexams?\b/i.test(deadline?.title || "");

/** Whole calendar days from today to a YYYY-MM-DD date. Clock changes don't affect it. */
export function daysUntil(due, now = new Date()) {
  const [year, month, day] = String(due).slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

export function describeDays(days) {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 1) return `in ${days} days`;
  return days === -1 ? "yesterday" : `${-days} days ago`;
}

/** Topics in the exam's subject that aren't known well yet, weakest first (the skill map's own order). */
export const examTopics = (skills, subject) =>
  (skills || []).filter((skill) => skill.status !== "strong" && skill.subject && same(skill.subject, subject)).map((skill) => skill.topic);

/** Sessions for this subject still to come before the exam. `sessions` are rows of `Study`. */
export const plannedBefore = (sessions, exam, now = new Date()) =>
  (sessions || []).filter((row) => row.session_status !== "completed" && !row.completed && same(row.Subject, exam.subject)
    && String(row.Date) >= dateKey(now) && String(row.Date) < String(exam.due_date).slice(0, 10));

export function parseTopics(text) {
  const seen = new Set();
  return String(text || "").split("\n").map((line) => line.trim().replace(/\s+/g, " ").slice(0, 80))
    .filter((line) => line && !seen.has(line.toLowerCase()) && seen.add(line.toLowerCase()))
    .slice(0, MAX_TOPICS);
}

/**
 * Spreads topics over the days before an exam. Every topic is studied once first, in the order given.
 * If days are left, topics come round a second time and the last day is a mixed review, because coming back
 * to a topic after a gap helps it stick. Sessions avoid what is already planned.
 */
export function planRevision({ topics, examDate, startTime, minutes, studyDays = [], activities = [], now = new Date() }) {
  const days = [];
  for (let offset = 0; offset < Math.max(0, daysUntil(examDate, now)); offset += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    if (offset === 0 && new Date(`${dateKey(day)}T${startTime}:00`) <= now) continue;
    days.push(day);
  }
  const preferred = days.filter((day) => isPreferredStudyDay(day, studyDays));
  const usable = preferred.length ? preferred : days;
  if (!usable.length || !topics.length) return { sessions: [], leftOut: topics };

  const spare = usable.length - topics.length;
  const items = topics.slice(0, usable.length * PER_DAY).map((topic) => ({ topic, title: topic }));
  if (spare > 0 && topics.length > 1) {
    items.push(...topics.slice(0, spare - 1).map((topic) => ({ topic, title: `${topic}: practise again`, again: true })));
    items.push({ topic: null, title: "Mixed review", again: true });
  } else if (spare > 0) {
    items.push({ topic: topics[0], title: `${topics[0]}: practise again`, again: true });
  }

  const sessions = [];
  const leftOut = topics.slice(usable.length * PER_DAY);
  items.forEach((item, index) => {
    const slot = items.length > usable.length
      ? Math.floor((index * usable.length) / items.length)
      : Math.round((index * (usable.length - 1)) / Math.max(1, items.length - 1));
    const date = dateKey(usable[slot]);
    const busy = [...activities, ...sessions.map((row) => ({ id: row.title, date: new Date(`${row.date}T${row.startTime}:00`), duration: minutes }))];
    let time = startTime;
    while (time && addMinutesToTime(time, minutes)) {
      const clash = findPlannerConflicts(busy, `${date}T${time}:00`, minutes)[0];
      if (!clash) break;
      const end = new Date(clash.end_at);
      time = dateKey(end) === date ? `${pad(end.getHours())}:${pad(end.getMinutes())}` : "";
    }
    if (time && addMinutesToTime(time, minutes)) sessions.push({ ...item, date, startTime: time });
    else if (!item.again) leftOut.push(item.topic);
  });
  return { sessions, leftOut };
}
