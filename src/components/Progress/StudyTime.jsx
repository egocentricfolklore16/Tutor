import { lazy, Suspense, useMemo, useState } from "react";
import { CalendarCheck, Clock3, Library, Target } from "lucide-react";
import Card from "../common/Card";
import { PROGRESS_RANGES, formatStudyTime, summariseProgress } from "../../lib/progressStats.js";

// The chart code is large, so it must not hold up the rest of the page.
const StudyTrendChart = lazy(() => import("./StudyTrendChart"));

function changeFrom(previous, current, days) {
  if (!current && !previous) return "Finish a session to get started";
  if (!days) return "Since you joined";
  const difference = current - previous;
  if (Math.abs(difference) < 1 / 60) return `Same as the ${days} days before`;
  return `${formatStudyTime(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than the ${days} days before`;
}

/** Time studied, sessions, trend and subjects. The period buttons apply to all of them. */
function StudyTime({ sessions, resourceCount, dailyGoalHours, weeklyGoalHours }) {
  const [days, setDays] = useState(30);
  const stats = useMemo(() => summariseProgress(sessions, { days }), [sessions, days]);
  const tiles = [
    { icon: Clock3, label: "Time studied", value: formatStudyTime(stats.hoursStudied), note: changeFrom(stats.previousHours, stats.hoursStudied, days) },
    { icon: CalendarCheck, label: "Sessions finished", value: stats.finished, note: stats.studyDays ? `On ${stats.studyDays} ${stats.studyDays === 1 ? "day" : "different days"}` : "None in this period" },
    { icon: Target, label: "Plan kept", value: stats.planRate === null ? "–" : `${stats.planRate}%`, note: stats.planRate === null ? "No sessions were due" : stats.unfinished ? `${stats.unfinished} planned but not finished` : "Every due session finished" },
    { icon: Library, label: "Study files", value: resourceCount ?? "–", note: resourceCount === null ? "Couldn't be counted" : "Added so far, all time" },
  ];

  return (
    <section aria-labelledby="study-time-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="study-time-title" className="text-lg font-bold text-slate-900 dark:text-white">Your study time</h2>
        <div role="group" aria-label="Period" className="flex w-full rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800 sm:w-auto">
          {PROGRESS_RANGES.map((range) => (
            <button
              key={range.label}
              type="button"
              aria-pressed={days === range.days}
              onClick={() => setDays(range.days)}
              className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:px-4 ${days === range.days ? "bg-emerald-700 text-white shadow-sm" : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"}`}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 2xl:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value, note }) => (
          <Card key={label}>
            <dt className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Icon className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />{label}</dt>
            <dd className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</dd>
            <dd className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">{note}</dd>
          </Card>
        ))}
      </dl>

      <div className="mt-4">
        <Suspense fallback={<div className="h-[470px] rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-900" />}>
          <StudyTrendChart sessions={sessions} days={days} dailyGoalHours={dailyGoalHours} weeklyGoalHours={weeklyGoalHours} />
        </Suspense>
      </div>

      <Card as="section" aria-labelledby="subjects-title" className="mt-4">
        <h3 id="subjects-title" className="font-semibold text-slate-900 dark:text-white">Time by subject</h3>
        {stats.subjects.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">The subjects of your finished sessions will appear here.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {[...stats.subjects, ...(stats.otherSubjects ? [{ name: `${stats.otherSubjects.count} other ${stats.otherSubjects.count === 1 ? "subject" : "subjects"}`, hours: stats.otherSubjects.hours, other: true }] : [])].map((subject) => {
              const share = stats.hoursStudied ? Math.round((subject.hours / stats.hoursStudied) * 100) : 0;
              return (
                <li key={subject.name}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-semibold text-slate-800 dark:text-slate-100">{subject.name}</span>
                    <span className="shrink-0 text-slate-600 dark:text-slate-300">{formatStudyTime(subject.hours)} · {share}%</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                    <div className={`h-2 rounded-full ${subject.other ? "bg-slate-400" : "bg-emerald-600 dark:bg-emerald-400"}`} style={{ width: `${share}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
}

export default StudyTime;
