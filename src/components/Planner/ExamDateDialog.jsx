import { useId, useState } from "react";
import { useProfile } from "../../app/ProfileContext";
import { useCreateActivity } from "../../hooks/usePlanner";
import { EXAM_STATUS, dateKey } from "../../lib/examPlan.js";
import { getPrimarySubject, getSubjectChoices } from "../../lib/userSubjects.js";
import ResponsiveSheet from "../common/ResponsiveSheet";

const FIELD = "mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

/** Asks for the two things a revision plan needs: the subject and the date. */
function ExamDateDialog({ onClose, onSaved }) {
  const { profile } = useProfile();
  const { createActivity, isSaving } = useCreateActivity();
  const [subject, setSubject] = useState(getPrimarySubject(profile) || "");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const listId = useId();
  const today = dateKey(new Date());

  const save = async (event) => {
    event.preventDefault();
    const name = subject.trim();
    if (!name) return setError("Please enter the subject.");
    if (!date || date < today) return setError("Please choose today or a later date.");
    setError("");
    try {
      onSaved(await createActivity({ type: "deadline", title: `${name} exam`, subject: name, date, priority: EXAM_STATUS, reminder: 1440 }));
    } catch {
      setError("Your exam couldn't be saved. Please try again.");
    }
  };

  return (
    <ResponsiveSheet isOpen onClose={onClose} title="Add your exam">
      <form onSubmit={save} noValidate className="space-y-4">
        <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">Subject
          <input value={subject} maxLength={60} list={listId} autoComplete="off" onChange={(event) => setSubject(event.target.value)} className={FIELD} />
        </label>
        <datalist id={listId}>{getSubjectChoices(profile).map((choice) => <option key={choice} value={choice} />)}</datalist>
        <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">Exam date
          <input type="date" value={date} min={today} onChange={(event) => setDate(event.target.value)} className={FIELD} />
        </label>
        {error && <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
        <button type="submit" disabled={isSaving} className="min-h-12 w-full rounded-xl bg-emerald-700 px-5 text-base font-bold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-60">
          {isSaving ? "Saving..." : "Save exam"}
        </button>
      </form>
    </ResponsiveSheet>
  );
}

export default ExamDateDialog;
