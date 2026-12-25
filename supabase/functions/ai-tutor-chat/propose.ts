// Builds the schedule changes Lumo proposes: checks what the model asked for and words it for the student.
// No Deno APIs and no database access, so it can be unit-tested.
import { shiftDate } from "./context.ts";
import { clean, isRealDate, isValidTime, validateSchedule, type LocalNow } from "./limits.ts";
import type { RepeatRule, ScheduleChange } from "../_shared/scheduleChange.ts";

export type Built = ScheduleChange | { error: string };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const IMPORTANCE = ["Very Important", "Medium", "Not So Important"];
const PRIORITY = ["low", "medium", "high"];
const MAX_REMINDER_MINUTES = 1440;

const oneOf = (value: unknown, allowed: string[], fallback: string) => (allowed.includes(value as string) ? (value as string) : fallback);
const reminderOr = (value: unknown, fallback: number) => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_REMINDER_MINUTES ? (value as number) : fallback);
const hhmm = (value: unknown) => (typeof value === "string" && isValidTime(value.slice(0, 5)) ? value.slice(0, 5) : "");
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** "Friday 26 December", with the year when it isn't this one. */
export function sayDate(date: string, today: string): string {
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  const options: Intl.DateTimeFormatOptions = { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }) };
  return new Intl.DateTimeFormat("en-GB", options).format(new Date(`${date}T00:00:00Z`)).replace(",", "");
}

/** "4:00 PM", as the planner shows it. */
export function sayTime(time: string): string {
  const [hour, minute] = time.split(":");
  return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) >= 12 ? "PM" : "AM"}`;
}

export function sayLength(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" ");
}

const joinParts = (...parts: string[]) => parts.filter(Boolean).join(", ");
const nameOf = (subject: string, topic: string) => (topic && topic !== subject ? `${subject}: ${topic}` : subject);

export function buildSession(args: any, now: LocalNow, id: string): Built {
  const subject = clean(args.subject, 120);
  const topic = clean(args.topic, 200);
  if (!subject || !topic) return { error: "MISSING_SUBJECT_OR_TOPIC: ask the student which subject and topic." };
  const invalid = validateSchedule(args, now, { requireAll: true });
  if (invalid) return { error: invalid };
  return {
    id,
    kind: "session",
    state: "waiting",
    summary: nameOf(subject, topic),
    detail: joinParts(sayDate(args.date, now.date), sayTime(args.start_time), sayLength(args.duration_hours)),
    when: { date: args.date, start: args.start_time },
    values: {
      subject, topic, date: args.date, start: args.start_time, hours: args.duration_hours,
      importance: oneOf(args.importance, IMPORTANCE, "Medium"),
      activity: clean(args.activity_type, 40) || "study",
      reminder: reminderOr(args.reminder_minutes, 15),
    },
  };
}

export function buildMove(args: any, session: any, now: LocalNow, id: string): Built {
  const old = { date: isRealDate(session.Date) ? session.Date : "", start: hhmm(session.Start), hours: Number(session.Duration) || 0 };
  const next = { date: args.new_date ?? old.date, start: args.new_start_time ?? old.start, hours: args.new_duration_hours ?? old.hours };
  const moves = next.date !== old.date || next.start !== old.start;
  // A new length alone is fine for a session that has started; a new date or time must lie ahead.
  const invalid = validateSchedule(
    { ...(moves ? { date: next.date || undefined, start_time: next.start || undefined } : {}), duration_hours: args.new_duration_hours },
    now,
    { requireAll: false },
  );
  if (invalid) return { error: invalid };
  if (!moves && next.hours === old.hours) return { error: "NOTHING_TO_CHANGE: the session already has that date, time and length. Ask the student what should change." };

  const say = (s: typeof old) => joinParts(s.date && sayDate(s.date, now.date), s.start && sayTime(s.start), s.hours ? sayLength(s.hours) : "");
  const repeats = session.recurring && session.recurring !== "none";
  return {
    id,
    kind: "move",
    state: "waiting",
    summary: nameOf(clean(session.Subject, 120) || "Study session", clean(session.Topic, 200)),
    detail: `From ${say(old)} to ${say(next)}${repeats ? ". Its repeats in the planner stay where they are" : ""}`,
    target: session.id,
    when: moves && next.date ? { date: next.date, start: next.start || undefined } : null,
    values: {
      ...(next.date !== old.date ? { date: next.date } : {}),
      ...(next.start !== old.start ? { start: next.start } : {}),
      ...(next.hours !== old.hours ? { hours: next.hours } : {}),
    },
  };
}

const same = (a: unknown, b: unknown) => clean(a, 200).toLowerCase() === clean(b, 200).toLowerCase();

/** Planner repeats that belong to a session: the planner uses the topic as their title. */
export const rulesOf = (session: any, rules: any[]) => rules.filter((r) => same(r.title, session.Topic || session.Subject) && same(r.subject, session.Subject));

/** Planner repeats that fit what the student said, for when the first session is already finished. */
export function rulesNamed(rules: any[], subject: unknown, topic: unknown): any[] {
  const [s, t] = [clean(subject, 120).toLowerCase(), clean(topic, 200).toLowerCase()];
  return rules.filter((r) => {
    const text = `${clean(r.subject, 120)} ${clean(r.title, 200)}`.toLowerCase();
    return Boolean(s || t) && text.includes(s) && text.includes(t);
  });
}

/** `rules` are the planner repeats this replaces or stops. `session` is null when only those are left. */
export function buildRepeat(args: any, session: any | null, rules: any[], now: LocalNow, id: string): Built {
  const stop = rules.map((r) => r.id);
  const subject = clean(session ? session.Subject : rules[0]?.subject, 120);
  const topic = clean(session ? session.Topic : rules[0]?.title, 200);
  const base = { id, kind: "repeat" as const, state: "waiting" as const, summary: nameOf(subject || topic, topic), target: session?.id ?? null };

  if (args.recurring === "none") {
    if (!stop.length && (!session?.recurring || session.recurring === "none")) return { error: "NOT_REPEATING: that session does not repeat, so there is nothing to stop. Tell the student." };
    return { ...base, detail: "No more repeats in the planner. Sessions already on it stay", values: { recurring: "none", day: null, stop_rules: stop, rule: null } };
  }
  if (!["daily", "weekly"].includes(args.recurring)) return { error: "INVALID_REPEAT: recurring must be none, daily or weekly. Ask the student which." };
  if (!session) return { error: "No matching session found. Ask the student for more detail (subject, topic, or date)." };

  const date = isRealDate(session.Date) ? session.Date : now.date;
  const start = hhmm(session.Start) || "09:00";
  const weekly = args.recurring === "weekly";
  const day = Number.isInteger(args.recurring_day) && args.recurring_day >= 0 && args.recurring_day <= 6 ? args.recurring_day : weekdayOf(date);
  // The session itself is already on the planner, so its repeats begin the day after.
  const startDate = date >= now.date ? shiftDate(date, 1) : now.date;
  const minutes = Math.max(1, Math.round((Number(session.Duration) || 1) * 60));
  const rule: RepeatRule = {
    title: topic || subject || "Study session", subject: subject || null, start, minutes, start_date: startDate,
    frequency: args.recurring, days: weekly ? [day] : null, reminder: reminderOr(session.reminder_minutes, 15),
  };
  return {
    ...base,
    detail: joinParts(weekly ? `Every ${WEEKDAYS[day]}` : "Every day", sayTime(start), sayLength(minutes / 60)),
    values: { recurring: args.recurring, day: weekly ? day : null, stop_rules: stop, rule },
  };
}

export function buildDeadline(args: any, now: LocalNow, id: string): Built {
  const title = clean(args.title, 200);
  if (!title) return { error: "MISSING_TITLE: ask the student what is due." };
  if (!isRealDate(args.due_date)) return { error: "INVALID_DATE: due_date must be a real calendar date in YYYY-MM-DD format. Ask the student for the exact date." };
  if (args.due_date < now.date) return { error: `DATE_IN_PAST: ${args.due_date} is before today (${now.date}). Ask the student for a date that is today or later.` };
  // The column may not be empty, so no subject is saved as "".
  const subject = clean(args.subject, 120);
  return {
    id,
    kind: "deadline",
    state: "waiting",
    summary: title,
    detail: joinParts(`Due ${sayDate(args.due_date, now.date)}`, subject),
    when: { date: args.due_date },
    values: { title, subject, date: args.due_date, priority: oneOf(args.priority, PRIORITY, "medium"), reminder: reminderOr(args.reminder_minutes, 0) },
  };
}

export function buildBlock(args: any, now: LocalNow, id: string): Built {
  if (!isRealDate(args.date) || !isValidTime(args.start_time) || !isValidTime(args.end_time)) return { error: "INVALID_TIME: date must be YYYY-MM-DD and times 24-hour HH:MM. Ask the student for the exact time." };
  if (args.end_time <= args.start_time) return { error: "INVALID_TIME: end_time must be after start_time. Split a block that crosses midnight into two." };
  // A block that has already begun is still useful, so only its end has to lie ahead.
  if (args.date < now.date || (args.date === now.date && args.end_time <= now.time)) return { error: `DATE_IN_PAST: that time is over (it is ${now.date} ${now.time}). Ask the student for a later time.` };
  const purpose = clean(args.purpose, 200) || "Blocked time";
  return {
    id,
    kind: "block",
    state: "waiting",
    summary: purpose,
    detail: `${sayDate(args.date, now.date)}, ${sayTime(args.start_time)} to ${sayTime(args.end_time)}`,
    when: { date: args.date, start: args.end_time },
    values: { date: args.date, start: args.start_time, end: args.end_time, purpose },
  };
}
