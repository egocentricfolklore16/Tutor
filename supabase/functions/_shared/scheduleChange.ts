// Changes to a student's schedule that Lumo proposes and the student confirms.
// Used by ai-tutor-chat, which builds them, and by the app, which saves them. No Deno APIs.

export type ChangeKind = "session" | "move" | "repeat" | "deadline" | "block";
export type ChangeState = "waiting" | "confirmed" | "declined";

export interface RepeatRule {
  title: string;
  subject: string | null;
  start: string;
  minutes: number;
  start_date: string;
  frequency: "daily" | "weekly";
  days: number[] | null;
  reminder: number;
}

export interface ScheduleChange {
  id: string;
  kind: ChangeKind;
  state: ChangeState;
  /** What the student is agreeing to, e.g. "Biology: Cells" and "Friday 26 December, 4:00 PM, 1 hour". */
  summary: string;
  detail: string;
  /** The session that is changed. */
  target?: number | null;
  /** The moment it is planned for, to notice when that has passed before the student confirms. */
  when?: { date: string; start?: string } | null;
  values: Record<string, any>;
}

const KINDS: ChangeKind[] = ["session", "move", "repeat", "deadline", "block"];
const STATES: ChangeState[] = ["waiting", "confirmed", "declined"];
const DUPLICATE_KEY = "23505";

/** What a change does, before and after it is confirmed. */
export function changeTitle(change: ScheduleChange): string {
  const done = change.state === "confirmed";
  switch (change.kind) {
    case "session": return done ? "Study session added" : "Add study session";
    case "move": return done ? "Study session changed" : "Change study session";
    case "repeat":
      if (change.values.recurring === "none") return done ? "Repeats stopped" : "Stop repeating";
      return done ? "Session repeats" : "Repeat study session";
    case "deadline": return done ? "Deadline added" : "Add deadline";
    case "block": return done ? "Time blocked" : "Block time";
  }
}

/** Reads a saved proposal. Null if anything needed to show or save it is missing. */
export function readChange(raw: any): ScheduleChange | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !KINDS.includes(raw.kind)) return null;
  if (typeof raw.summary !== "string" || !raw.summary || !raw.values || typeof raw.values !== "object") return null;
  if (raw.kind === "move" && !Number.isInteger(raw.target)) return null;
  return {
    id: raw.id,
    kind: raw.kind,
    state: STATES.includes(raw.state) ? raw.state : "waiting",
    summary: raw.summary,
    detail: typeof raw.detail === "string" ? raw.detail : "",
    target: Number.isInteger(raw.target) ? raw.target : null,
    when: typeof raw.when?.date === "string" ? raw.when : null,
    values: raw.values,
  };
}

/** True once the planned moment is over. `date` and `time` are the student's own: YYYY-MM-DD and HH:MM. */
export function hasPassed(change: ScheduleChange, date: string, time: string): boolean {
  if (!change.when) return false;
  if (change.when.date !== date) return change.when.date < date;
  return Boolean(change.when.start && change.when.start < time);
}

export type ApplyResult = { row: any } | { problem: "gone" };

/**
 * Saves one change as the signed-in student. Confirming twice saves it once.
 * Every column is named here, so nothing else in a proposal can reach the database.
 * Throws when the database refuses; "gone" means the session was deleted in the meantime.
 */
export async function applyChange(db: any, userId: string, change: ScheduleChange): Promise<ApplyResult> {
  const v = change.values;
  const must = async (query: any) => {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  };
  /** The proposal's own id is the row's id, so a repeat of the same insert is refused as a duplicate. */
  const insertOnce = async (table: string, row: Record<string, unknown>) => {
    const { error } = await db.from(table).insert({ id: change.id, user_id: userId, ...row });
    if (error && error.code !== DUPLICATE_KEY) throw error;
    return { row: { id: change.id, ...row } };
  };
  const updateSession = async (updates: Record<string, unknown>): Promise<ApplyResult> => {
    const row = await must(db.from("Study").update(updates).eq("id", change.target).eq("user_id", userId).select().maybeSingle());
    return row ? { row } : { problem: "gone" };
  };

  switch (change.kind) {
    case "session": {
      // Sessions are numbered by the database, so look for the same session instead.
      const same = await must(db.from("Study").select("*").eq("user_id", userId).eq("Subject", v.subject).eq("Topic", v.topic).eq("Date", v.date).eq("Start", v.start).limit(1));
      if (same?.length) return { row: same[0] };
      return {
        row: await must(db.from("Study").insert({
          user_id: userId, Subject: v.subject, Topic: v.topic, Date: v.date, Start: v.start, Duration: v.hours,
          Status: v.importance, activity_type: v.activity, reminder_minutes: v.reminder,
          recurring: "none", repeat: false, session_status: "active",
        }).select().single()),
      };
    }
    case "move": {
      const updates: Record<string, unknown> = {};
      if (v.date) updates.Date = v.date;
      if (v.start) updates.Start = v.start;
      if (v.hours) updates.Duration = v.hours;
      return updateSession(updates);
    }
    case "repeat": {
      let result: ApplyResult = { row: null };
      // The session's own fields drive its reminders; the planner draws repeats from recurring_sessions.
      if (change.target) {
        result = await updateSession({ recurring: v.recurring, repeat: v.recurring !== "none", recurring_day: v.day ?? null });
        if ("problem" in result && v.rule) return result;
      }
      if (v.stop_rules?.length) {
        await must(db.from("recurring_sessions").update({ is_active: false }).eq("user_id", userId).in("id", v.stop_rules));
        result = { row: null };
      }
      if (v.rule) {
        const rule: RepeatRule = v.rule;
        await insertOnce("recurring_sessions", {
          title: rule.title, subject: rule.subject, start_time: rule.start, duration_minutes: rule.minutes,
          frequency: rule.frequency, days_of_week: rule.days, start_date: rule.start_date, end_date: null,
          reminder_minutes: rule.reminder, is_active: true,
        });
      }
      return result;
    }
    case "deadline":
      return insertOnce("deadlines", { title: v.title, subject: v.subject, due_date: v.date, status: v.priority, reminder_minutes: v.reminder });
    case "block":
      return insertOnce("time_blocks", { block_date: v.date, start_time: v.start, end_time: v.end, purpose: v.purpose });
  }
}
