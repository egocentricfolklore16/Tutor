/** Ways to split a study session. Minutes of work, then minutes of break. */
export const FOCUS_CYCLES = [
  { id: "off", label: "No breaks" },
  { id: "25-5", label: "25 min work, 5 min break", work: 25, rest: 5 },
  { id: "50-10", label: "50 min work, 10 min break", work: 50, rest: 10 },
];

export const findCycle = (id) => FOCUS_CYCLES.find((cycle) => cycle.id === id) || FOCUS_CYCLES[0];

/** Seconds of work left in a round that began when the study clock read `startedAt`. Null without breaks. */
export function workSecondsLeft(cycle, startedAt, studiedSeconds) {
  if (!cycle.work) return null;
  return Math.max(0, cycle.work * 60 - Math.max(0, studiedSeconds - startedAt));
}

/** Seconds until a moment. Uses the real time, so a break also passes while the phone is locked. */
export const secondsUntil = (endsAt, now) => Math.max(0, Math.ceil((endsAt - now) / 1000));

export function formatClock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const two = (value) => String(value).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  return `${hours ? `${two(hours)}:` : ""}${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

/** "3 minutes", or "" for an absence too short to mention. */
export function describeAway(milliseconds) {
  if (!(milliseconds >= 30_000)) return "";
  const minutes = Math.max(1, Math.round(milliseconds / 60_000));
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}
