import { useCallback, useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Link } from "react-router-dom";
import { useProfile } from "../../app/ProfileContext";
import { dateKey, daysUntil, describeDays, isExam, plannedBefore } from "../../lib/examPlan.js";
import { canonicalGoal } from "../../lib/primaryGoal.js";
import supabase from "../../lib/supabase";
import Card from "../common/Card";
import ExamDateDialog from "../Planner/ExamDateDialog";
import RevisionPlanDialog from "../Planner/RevisionPlanDialog";

const BUTTON = "inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2";

/** The next exam and its revision. With no exam, it asks for a date only if exams are the student's goal. */
function ExamCard({ onReady }) {
  const { userId, profile, isLoading: isProfileLoading } = useProfile();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [planning, setPlanning] = useState(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setFailed(false);
    const today = dateKey(new Date());
    const [deadlines, sessions] = await Promise.all([
      supabase.from("deadlines").select("id, title, subject, due_date, status").eq("user_id", userId).gte("due_date", today).order("due_date").limit(50),
      supabase.from("Study").select("Subject, Date, session_status, completed").eq("user_id", userId).gte("Date", today).limit(500),
    ]);
    const error = deadlines.error || sessions.error;
    if (error) {
      console.error("Unable to load exams:", error);
      setFailed(true);
      return;
    }
    setData({ exams: deadlines.data.filter(isExam), sessions: sessions.data });
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const ready = failed || (Boolean(data) && !isProfileLoading);
  useEffect(() => {
    if (ready) onReady?.("exam");
  }, [ready, onReady]);

  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        We couldn&apos;t load your exams.
        <button type="button" onClick={load} className="min-h-11 rounded-xl px-3 font-semibold text-emerald-700 dark:text-emerald-300">Try again</button>
      </div>
    );
  }
  if (!data) return null;

  const [exam, ...later] = data.exams;
  if (!exam && canonicalGoal(profile?.primary_goal) !== "Prepare for an exam") return null;
  const days = exam ? daysUntil(exam.due_date) : null;
  const planned = exam ? plannedBefore(data.sessions, exam).length : 0;

  return (
    <Card as="section" aria-labelledby="exam-title" className="flex flex-wrap items-center gap-4">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200"><CalendarDays className="h-6 w-6" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 basis-40">
        <h2 id="exam-title" className="break-words text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">{exam ? `${exam.title} ${describeDays(days)}` : "When is your exam?"}</h2>
        <p className="text-sm text-slate-700 dark:text-slate-300">
          {!exam ? "Add the date and we'll help you plan your revision." : days === 0 ? "Good luck!" : planned ? `${planned} ${exam.subject} session${planned === 1 ? "" : "s"} planned before it.` : "No revision planned yet."}
          {later.length > 0 && <> <Link to="/Planner" className="font-semibold text-emerald-800 underline dark:text-emerald-300">{later.length} more exam{later.length === 1 ? "" : "s"}</Link></>}
        </p>
      </div>
      {!exam && <button type="button" onClick={() => setAdding(true)} className={BUTTON}>Add exam date</button>}
      {exam && days > 0 && <button type="button" onClick={() => setPlanning(exam)} className={BUTTON}>{planned ? "Plan more" : "Plan revision"}</button>}
      {adding && <ExamDateDialog onClose={() => setAdding(false)} onSaved={(saved) => { setAdding(false); load(); if (daysUntil(saved.due_date) > 0) setPlanning(saved); }} />}
      {planning && <RevisionPlanDialog exam={planning} onClose={() => setPlanning(null)} onSaved={() => { setPlanning(null); load(); }} />}
    </Card>
  );
}

export default ExamCard;
