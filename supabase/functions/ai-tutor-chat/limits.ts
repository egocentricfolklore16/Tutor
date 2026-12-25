import { withoutSourceLinks } from "./sources.ts";

export const MAX_STUDENT_MESSAGE_CHARS = 4000;
export const MAX_HISTORY_MESSAGES = 20;
export const MAX_HISTORY_MESSAGE_CHARS = 4000;
export const MAX_HISTORY_TOTAL_CHARS = 8000;
export const RATE_LIMIT_WINDOW_MINUTES = 10;
export const RATE_LIMIT_MAX_REQUESTS = 30;
export const DAILY_LIMIT_DEFAULT = 150;

export interface Usage {
  recent: number | null;
  today: number | null;
  failed: boolean;
}

/** Why a request must wait, or null if it may go ahead. If usage can't be read, nothing is spent. */
export function usageBlock({ recent, today, failed }: Usage, dailyLimit = DAILY_LIMIT_DEFAULT) {
  if (failed) {
    return { status: 503, retryAfter: "30", error: "The tutor can't start right now. Your message is safe, so please try again in a moment." };
  }
  if ((recent ?? 0) >= RATE_LIMIT_MAX_REQUESTS) {
    return { status: 429, retryAfter: "60", error: "You're sending messages very quickly. Please wait a minute and try again." };
  }
  if ((today ?? 0) >= dailyLimit) {
    return { status: 429, retryAfter: "3600", error: "You've reached the tutor's limit for the last 24 hours. Your notes, cards and quizzes are still open to study with." };
  }
  return null;
}
export const MIN_SESSION_HOURS = 0.25;
export const MAX_SESSION_HOURS = 12;

export function clean(v: unknown, max = 120): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\{\{|\}\}/g, "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function safeTimeZone(tz: unknown): string {
  return isValidTimeZone(tz) ? tz : "UTC";
}

export interface LocalNow {
  date: string;
  time: string;
  weekday: string;
  offset: string;
  timeZone: string;
}

export function localNow(timeZone: unknown, now: Date = new Date()): LocalNow {
  const tz = safeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "long" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  let offset = "";
  try {
    const raw = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
    offset = raw === "GMT" ? "+00:00" : raw.replace("GMT", "");
  } catch {
    offset = "";
  }
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}`, weekday: get("weekday"), offset, timeZone: tz };
}

export function isRealDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isValidTime(s: unknown): s is string {
  return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function validateSchedule(args: { date?: unknown; start_time?: unknown; duration_hours?: unknown }, now: LocalNow, opts: { requireAll: boolean }): string | null {
  const { date, start_time, duration_hours } = args;
  if (date !== undefined && date !== null) {
    if (!isRealDate(date)) return "INVALID_DATE: date must be a real calendar date in YYYY-MM-DD format. Ask the student for the exact date.";
    if (date < now.date) return `DATE_IN_PAST: ${date} is before today (${now.date}). Ask the student for a date that is today or later.`;
  } else if (opts.requireAll) {
    return "MISSING_DATE: ask the student which date.";
  }
  if (start_time !== undefined && start_time !== null) {
    if (!isValidTime(start_time)) return "INVALID_TIME: start_time must be 24-hour HH:MM. Ask the student for the exact time.";
    if (date === now.date && start_time < now.time) return `TIME_IN_PAST: ${start_time} has already passed today (it is ${now.time}). Ask for a later time.`;
  } else if (opts.requireAll) {
    return "MISSING_TIME: ask the student what time.";
  }
  if (duration_hours !== undefined && duration_hours !== null) {
    if (typeof duration_hours !== "number" || !Number.isFinite(duration_hours) || duration_hours < MIN_SESSION_HOURS || duration_hours > MAX_SESSION_HOURS) {
      return `INVALID_DURATION: duration_hours must be between ${MIN_SESSION_HOURS} and ${MAX_SESSION_HOURS}. Ask the student how long.`;
    }
  } else if (opts.requireAll) {
    return "MISSING_DURATION: ask the student how long the session should be.";
  }
  return null;
}

export function sanitizeHistory(history: unknown): { role: "user" | "assistant"; content: string }[] {
  if (!Array.isArray(history)) return [];
  const ok = history.filter((m) => m && typeof m === "object" && ((m as any).role === "user" || (m as any).role === "assistant") && typeof (m as any).content === "string" && (m as any).content.length > 0).map((m: any) => ({ role: m.role as "user" | "assistant", content: withoutSourceLinks(String(m.content)).slice(0, MAX_HISTORY_MESSAGE_CHARS) }));
  // Keep the newest turns that fit: long histories would use up the model's tokens-per-minute limit.
  const kept: typeof ok = [];
  let budget = MAX_HISTORY_TOTAL_CHARS;
  for (const turn of ok.slice(-MAX_HISTORY_MESSAGES).reverse()) {
    if (kept.length && turn.content.length > budget) break;
    budget -= turn.content.length;
    kept.unshift(turn);
  }
  return kept;
}
