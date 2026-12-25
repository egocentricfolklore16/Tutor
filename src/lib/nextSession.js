const startOf = (session) => {
  const time = Date.parse(`${session.Date}T${session.Start || "00:00:00"}`);
  return Number.isNaN(time) ? Infinity : time;
};

const lastTouched = (session) => Date.parse(session.paused_at || session.last_active_at || "") || 0;

const hasProgress = (session) =>
  session.session_status === "paused" || Number(session.elapsed_seconds) > 0 || session.time_left != null;

/**
 * The one session the home page should offer: work already started comes first (latest first),
 * then today's or the next planned session, then the most recent missed one.
 */
export function pickNextSession(sessions, now = new Date()) {
  const open = (sessions || []).filter((session) => session && session.session_status !== "completed" && !session.completed);
  if (!open.length) return null;

  const started = open.filter(hasProgress).sort((a, b) => lastTouched(b) - lastTouched(a) || startOf(b) - startOf(a));
  if (started.length) return { session: started[0], kind: "resume" };

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const planned = [...open].sort((a, b) => startOf(a) - startOf(b));
  const upcoming = planned.find((session) => startOf(session) >= today);
  if (upcoming) {
    const isToday = startOf(upcoming) < today + 24 * 60 * 60 * 1000;
    return { session: upcoming, kind: isToday ? "today" : "upcoming" };
  }
  return { session: planned.at(-1), kind: "missed" };
}

/** Minutes left in a started session, or its planned length. */
export function minutesLeft(session) {
  const left = session?.time_left == null ? NaN : Number(session.time_left);
  if (Number.isFinite(left) && left > 0) return Math.max(1, Math.round(left / 60));
  const planned = Math.round((Number.parseFloat(session?.Duration) || 0) * 60);
  return planned || null;
}
