export const NEW_CARDS_PER_DAY = 20;
export const GRADES = ["again", "hard", "good", "easy"];

const DEFAULT_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 3.5;
const MAX_INTERVAL_DAYS = 365;
const FIRST_INTERVAL_DAYS = { hard: 1, good: 2, easy: 4 };

const startOfLocalDay = (date, addDays = 0) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + addDays);

const clampEase = (ease) => Math.round(Math.min(MAX_EASE, Math.max(MIN_EASE, ease)) * 100) / 100;

/**
 * SM-2 style scheduling. `schedule` is null for a card that has never been reviewed.
 * Cards fall due at local midnight, so everything for a day is available all day.
 */
export function scheduleCard(schedule, grade, now = new Date()) {
  if (!GRADES.includes(grade)) throw new Error(`Unknown review grade: ${grade}`);

  const ease = Number(schedule?.ease) || DEFAULT_EASE;
  const interval = Number(schedule?.interval_days) || 0;
  const repetitions = Number(schedule?.repetitions) || 0;
  const lapses = Number(schedule?.lapses) || 0;
  const isLearning = repetitions === 0;

  if (grade === "again") {
    return {
      interval_days: 0,
      ease: isLearning ? ease : clampEase(ease - 0.2),
      repetitions: 0,
      lapses: isLearning ? lapses : lapses + 1,
      due_at: now.toISOString(),
      last_reviewed_at: now.toISOString(),
    };
  }

  let nextInterval = FIRST_INTERVAL_DAYS[grade];
  let nextEase = ease;
  if (!isLearning) {
    const hard = Math.max(interval + 1, Math.round(interval * 1.2));
    const good = Math.max(hard + 1, Math.round(interval * ease));
    const easy = Math.max(good + 1, Math.round(interval * ease * 1.3));
    nextInterval = { hard, good, easy }[grade];
    nextEase = clampEase(ease + { hard: -0.15, good: 0, easy: 0.15 }[grade]);
  }
  nextInterval = Math.min(MAX_INTERVAL_DAYS, nextInterval);

  return {
    interval_days: nextInterval,
    ease: nextEase,
    repetitions: repetitions + 1,
    lapses,
    due_at: startOfLocalDay(now, nextInterval).toISOString(),
    last_reviewed_at: now.toISOString(),
  };
}

/** Due cards (most overdue first), then new cards up to what is left of today's limit. */
export function buildReviewQueue(cards, schedules, now = new Date(), newLimit = NEW_CARDS_PER_DAY) {
  const byCard = new Map(schedules.map((schedule) => [schedule.flashcard_id, schedule]));
  const today = startOfLocalDay(now);
  const startedToday = schedules.filter((schedule) => new Date(schedule.created_at) >= today).length;
  const due = [];
  const fresh = [];
  let nextDueAt = null;

  cards.forEach((card) => {
    const schedule = byCard.get(card.id);
    if (!schedule) {
      fresh.push({ card, schedule: null });
      return;
    }
    const dueAt = new Date(schedule.due_at);
    if (dueAt <= now) due.push({ card, schedule });
    else if (!nextDueAt || dueAt < nextDueAt) nextDueAt = dueAt;
  });

  due.sort((a, b) => new Date(a.schedule.due_at) - new Date(b.schedule.due_at));
  const newToday = fresh.slice(0, Math.max(0, newLimit - startedToday));

  // New cards held back by the limit become available tomorrow.
  if (fresh.length > newToday.length) {
    const tomorrow = startOfLocalDay(now, 1);
    if (!nextDueAt || tomorrow < nextDueAt) nextDueAt = tomorrow;
  }

  return { queue: [...due, ...newToday], dueCount: due.length, newCount: newToday.length, nextDueAt };
}

export function formatInterval(days) {
  if (days <= 0) return "Soon";
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return "1y";
}
