import { toDate } from "./dates.js";

/**
 * Totals for the Progress page. Finished sessions carry `isCompleted`; the rest are still planned.
 * A planned session whose date has passed was missed, so it never counts as study done.
 */
export function summariseProgress(sessions, now = new Date()) {
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const days = new Set();
  const subjects = new Set();
  const hoursBySubject = {};
  const totals = { plannedHours: 0, completedHours: 0, completedSessions: 0, upcoming: 0 };

  for (const session of sessions) {
    const hours = Number.parseFloat(session.Duration) || 0;
    const date = toDate(session.Date);
    totals.plannedHours += hours;
    if (session.Subject) subjects.add(session.Subject);
    const subject = session.Subject || "Uncategorised";
    hoursBySubject[subject] = (hoursBySubject[subject] || 0) + hours;
    if (session.isCompleted) {
      totals.completedHours += hours;
      totals.completedSessions += 1;
      if (date) days.add(date.toISOString().slice(0, 10));
    } else if (date && date > endOfToday) {
      totals.upcoming += 1;
    }
  }

  return {
    ...totals,
    completionRate: totals.plannedHours ? Math.round((totals.completedHours / totals.plannedHours) * 100) : 0,
    studyDays: days.size,
    subjects: subjects.size,
    topSubjects: Object.entries(hoursBySubject).sort(([, a], [, b]) => b - a).slice(0, 5),
  };
}
