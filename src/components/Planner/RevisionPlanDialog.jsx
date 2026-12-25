import { useEffect, useMemo, useState } from "react";
import { useProfile } from "../../app/ProfileContext";
import { useCreateActivity, usePlannerActivities } from "../../hooks/usePlanner";
import { useSkillMap } from "../../hooks/useSkillMap";
import { MAX_TOPICS, daysUntil, describeDays, examTopics, parseTopics, planRevision } from "../../lib/examPlan.js";
import { getPlannerDefaults } from "../../lib/plannerUtils.js";
import ResponsiveSheet from "../common/ResponsiveSheet";

const FIELD = "mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const LABEL = "block text-sm font-semibold text-slate-800 dark:text-slate-200";

const showDate = (date) => new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** Proposes revision sessions before an exam and saves them only when the student agrees. */
function RevisionPlanDialog({ exam, onClose, onSaved }) {
  const { profile } = useProfile();
  const { skills, failed: skillsFailed } = useSkillMap();
  const examDate = String(exam.due_date).slice(0, 10);
  const { activities, isLoading, error: plannerError } = usePlannerActivities({ to: examDate });
  const { createStudySessions, isSaving } = useCreateActivity();
  const [text, setText] = useState(null);
  const [startTime, setStartTime] = useState(() => (/^(morning|afternoon|evening)$/i.test(profile?.preferred_time || "") ? getPlannerDefaults(profile.preferred_time).startTime : "17:00"));
  const [minutes, setMinutes] = useState(30);
  const [error, setError] = useState("");
  const ready = Boolean(skills || skillsFailed) && !isLoading;
  const known = useMemo(() => {
    const planned = new Set(activities.filter((item) => item.type === "study").map((item) => String(item.title).toLowerCase()));
    return examTopics(skills, exam.subject).filter((topic) => !planned.has(topic.toLowerCase())).slice(0, MAX_TOPICS);
  }, [activities, exam.subject, skills]);

  // Fill the list once. After that it belongs to the student.
  useEffect(() => {
    if (ready && text === null) setText(known.join("\n"));
  }, [known, ready, text]);

  const topics = parseTopics(text);
  const { sessions, leftOut } = planRevision({ topics, examDate, startTime: startTime || "17:00", minutes, studyDays: profile?.study_days, activities });

  const save = async () => {
    setError("");
    try {
      await createStudySessions(sessions.map((session) => ({ title: session.title, subject: exam.subject, date: session.date, startTime: session.startTime, duration: minutes })));
      onSaved(sessions.length);
    } catch {
      setError("Your plan couldn't be saved, so nothing was added. Please try again.");
    }
  };

  return (
    <ResponsiveSheet isOpen onClose={onClose} title={`Plan for ${exam.title}`}>
      {plannerError ? (
        <p role="alert" className="text-base text-slate-800 dark:text-slate-200">We couldn&apos;t load your planner, so we can&apos;t tell when you&apos;re free. Please close this and try again.</p>
      ) : !ready || text === null ? (
        <p role="status" className="text-base text-slate-700 dark:text-slate-300">Checking what you know and when you&apos;re free...</p>
      ) : (
        <div className="space-y-4">
          <p className="text-base text-slate-700 dark:text-slate-300">Your exam is {describeDays(daysUntil(examDate))}.</p>
          <label className={LABEL}>Topics to revise, one per line
            <textarea rows={4} value={text} onChange={(event) => setText(event.target.value)} placeholder={"Type each topic on its own line"} className={`${FIELD} py-2`} />
          </label>
          <p className="!mt-1 text-sm text-slate-600 dark:text-slate-300">
            {known.length ? "We started with topics from your quizzes and cards that need more work. Add any others in your exam." : `We don't have any ${exam.subject} results to go on yet, so please add your topics.`}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className={LABEL}>Start time
              <input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} className={FIELD} />
            </label>
            <label className={LABEL}>Length
              <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} className={FIELD}>
                {[20, 30, 45, 60].map((value) => <option key={value} value={value}>{value} minutes</option>)}
              </select>
            </label>
          </div>
          <div aria-live="polite">
            {topics.length > 0 && !sessions.length && <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">There&apos;s no free time left before the exam. Try an earlier or later start time, or shorter sessions.</p>}
            {sessions.length > 0 && (
              <>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Your plan: {sessions.length} session{sessions.length === 1 ? "" : "s"}</h3>
                <ol className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {sessions.map((session) => (
                    <li key={`${session.date}-${session.startTime}`} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
                      <span className="min-w-0 break-words text-base font-semibold text-slate-900 dark:text-slate-100">{session.title}</span>
                      <span className="text-sm text-slate-600 dark:text-slate-300">{showDate(session.date)}, {session.startTime}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {sessions.length > 0 && leftOut.length > 0 && <p className="mt-2 text-sm font-semibold text-amber-800 dark:text-amber-200">These don&apos;t fit before the exam: {leftOut.join(", ")}.</p>}
          </div>
          {error && <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
          <button type="button" onClick={save} disabled={isSaving || !sessions.length} className="min-h-12 w-full rounded-xl bg-emerald-700 px-5 text-base font-bold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-60">
            {isSaving ? "Adding..." : sessions.length ? `Add ${sessions.length} session${sessions.length === 1 ? "" : "s"} to my planner` : "Add to my planner"}
          </button>
        </div>
      )}
    </ResponsiveSheet>
  );
}

export default RevisionPlanDialog;
