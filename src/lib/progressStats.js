import { localDateKey } from "./dates.js";

/** The periods a student can look at. `days: null` means everything. */
export const PROGRESS_RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: null, label: "All time" },
];

const TOP_SUBJECTS = 5;

const keyDaysBefore = (now, days) => {
  const date = new Date(now);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return localDateKey(date);
};

/** 1.75 → "1h 45m". */
export function formatStudyTime(hours) {
  const minutes = Math.max(0, Math.round((Number(hours) || 0) * 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/**
 * Totals for the Progress page over the last `days` days, today included.
 * Finished sessions carry `isCompleted`. The rest are still planned: one whose day has passed was not
 * finished, unless the student ticked it off in the planner (`completed`). Only finished sessions count
 * as time studied. `planRate` is null when no session was due, because 0% would look like a failure.
 */
export function summariseProgress(sessions, { days = null, now = new Date() } = {}) {
  const today = localDateKey(now);
  const start = days ? keyDaysBefore(now, days - 1) : "";
  const previousStart = days ? keyDaysBefore(now, days * 2 - 1) : "";
  const studyDays = new Set();
  const bySubject = new Map();
  let hoursStudied = 0;
  let previousHours = 0;
  let finished = 0;
  let ticked = 0;
  let unfinished = 0;
  let upcoming = 0;

  for (const session of sessions) {
    const key = localDateKey(session.Date);
    if (!session.isCompleted) {
      if (!key) continue;
      if (session.completed) {
        if (key >= start && key <= today) ticked += 1;
      } else if (key >= today) upcoming += 1;
      else if (key >= start) unfinished += 1;
      continue;
    }

    const hours = Math.max(0, Number.parseFloat(session.Duration) || 0);
    if (days && key < start) {
      if (key >= previousStart) previousHours += hours;
      continue;
    }
    hoursStudied += hours;
    finished += 1;
    if (key) studyDays.add(key);
    const name = String(session.Subject ?? "").trim().replace(/\s+/g, " ") || "No subject";
    const subject = bySubject.get(name.toLowerCase()) || { name, hours: 0, sessions: 0 };
    subject.hours += hours;
    subject.sessions += 1;
    bySubject.set(name.toLowerCase(), subject);
  }

  const due = finished + ticked + unfinished;
  const ranked = [...bySubject.values()].sort((a, b) => b.hours - a.hours);
  const rest = ranked.slice(TOP_SUBJECTS);
  return {
    hoursStudied,
    previousHours,
    finished,
    unfinished,
    upcoming,
    planRate: due ? Math.round(((finished + ticked) / due) * 100) : null,
    studyDays: studyDays.size,
    subjectCount: bySubject.size,
    subjects: ranked.slice(0, TOP_SUBJECTS),
    otherSubjects: rest.length ? { count: rest.length, hours: rest.reduce((sum, { hours }) => sum + hours, 0) } : null,
  };
}

/** Hours finished since Sunday, the day the streak card's week starts too. */
export function hoursThisWeek(sessions, now = new Date()) {
  const sunday = keyDaysBefore(now, new Date(now).getDay());
  return sessions.reduce((sum, session) => (
    session.isCompleted && localDateKey(session.Date) >= sunday ? sum + (Number.parseFloat(session.Duration) || 0) : sum
  ), 0);
}
