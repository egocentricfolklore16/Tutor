import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import Card from "../common/Card";
import { formatStudyTime } from "../../lib/progressStats.js";

const link = "inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-emerald-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-300 dark:hover:bg-slate-800";

/** Where the student stands this week, and what to do next. */
function WeeklyGoalCard({ hours, goalHours, upcoming, unfinished }) {
  const percent = Math.min(100, Math.round((hours / goalHours) * 100));
  const reached = hours >= goalHours;
  return (
    <Card as="section" aria-labelledby="weekly-goal-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="weekly-goal-title" className="font-semibold text-slate-900 dark:text-white">This week</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            <span className="text-4xl font-black tracking-tight text-slate-900 dark:text-white">{formatStudyTime(hours)}</span> of your {formatStudyTime(goalHours)} goal
          </p>
        </div>
        <Link to="/courses" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900">
          {hours > 0 ? "Keep studying" : "Start studying"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <div role="progressbar" aria-labelledby="weekly-goal-title" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${formatStudyTime(hours)} of ${formatStudyTime(goalHours)}`} className="mt-4 h-3 overflow-hidden rounded-full bg-emerald-100 dark:bg-slate-800">
        <div className="h-full rounded-full bg-emerald-600 transition-[width] duration-500 motion-reduce:transition-none dark:bg-emerald-400" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
        {reached ? "You reached your goal. Anything more this week is a bonus." : `${formatStudyTime(goalHours - hours)} to go by Saturday night.`}
      </p>
      <div className="-mx-3 mt-2 flex flex-wrap">
        <Link to="/Planner" className={link}>{upcoming ? `${upcoming} ${upcoming === 1 ? "session" : "sessions"} coming up` : "Plan a session"}</Link>
        {unfinished > 0 && <Link to="/Planner" className={link}>{`Reschedule ${unfinished} unfinished ${unfinished === 1 ? "session" : "sessions"}`}</Link>}
        <Link to="/Settings" className={link}>Change goal</Link>
      </div>
    </Card>
  );
}

export default WeeklyGoalCard;
