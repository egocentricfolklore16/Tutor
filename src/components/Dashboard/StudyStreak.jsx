import React from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Flame,
  RefreshCw,
  Snowflake,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

const MILESTONES = [7, 30, 100, 365];
const dayCount = (count) => `${count} ${count === 1 ? "day" : "days"}`;

function milestoneMessage(streak) {
  const next = MILESTONES.find((days) => days > streak);
  return next ? `${dayCount(next - streak)} to go until a ${next}-day streak.` : "Over a year of studying. Keep it up!";
}

function StudyStreak({
  currentStreak,
  longestStreak,
  todayCompleted,
  freezeTokens = 0,
  weekDays = [],
  loading,
  error,
  onRetry,
}) {
  const navigate = useNavigate();

  if (error) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80" aria-labelledby="study-streak-title">
        <div className="flex min-h-[180px] flex-col items-center justify-center gap-3 rounded-2xl bg-slate-50 p-6 text-center dark:bg-slate-900">
          <AlertCircle className="h-6 w-6 text-rose-500" aria-hidden="true" />
          <h2 id="study-streak-title" className="text-base font-bold text-slate-900 dark:text-slate-100">Unable to load streak</h2>
          <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">Check your connection and try again.</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-500 dark:hover:bg-emerald-400 motion-reduce:transition-none"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      </section>
    );
  }

  if (loading || currentStreak === null) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80" aria-labelledby="study-streak-title" aria-busy="true">
        {/* As tall as the loaded card, so that nothing below it moves. */}
        <div className="flex min-h-[492px] sm:min-h-[395px] flex-col items-center justify-center gap-3 rounded-2xl bg-slate-50 p-6 text-center dark:bg-slate-900">
          <span className="text-[11px] uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Study streak</span>
          <span className="h-10 w-24 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          <p id="study-streak-title" className="text-sm leading-6 text-slate-600 dark:text-slate-300">Loading streak…</p>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80" aria-labelledby="study-streak-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300">
            <Flame className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="study-streak-title" className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">Study streak</h2>
            <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">
              {todayCompleted
                ? "You studied today, so your streak is safe."
                : currentStreak > 0
                ? `Finish a session before 3:00 AM to keep your ${currentStreak}-day streak.`
                : "Finish a session today to start a streak."}
            </p>
          </div>
        </div>
        <div className="flex items-baseline gap-2 rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-900">
          <span className="text-3xl font-black tracking-tight text-slate-900 dark:text-slate-50">{currentStreak}</span>
          <span className="text-sm text-slate-600 dark:text-slate-300">{currentStreak === 1 ? "day" : "days"} in a row</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-900">
          <p className="text-xs text-slate-600 dark:text-slate-300">Longest streak</p>
          <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">{longestStreak === null ? "–" : dayCount(longestStreak)}</p>
        </div>
        <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-900">
          <p className="text-xs text-slate-600 dark:text-slate-300">Streak freezes</p>
          <p className="mt-1 flex items-center gap-2 text-sm font-bold text-sky-700 dark:text-sky-300">
            <Snowflake className="h-4 w-4" aria-hidden="true" /> {freezeTokens}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Each one covers a missed day.</p>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">This week</h3>
        <ul className="mt-3 grid grid-cols-7 gap-2" aria-label="Streak activity this week">
          {weekDays.map((day, index) => {
            const state = day.state;
            const statusLabels = {
              completed: "Completed",
              frozen: "Protected by a freeze",
              "today-pending": "Needs a session today",
              missed: "Missed",
              future: "Upcoming",
            };
            const label = statusLabels[state] || "No activity";
            return (
              <li key={`${day.label}-${day.dateStr || index}`} className="flex min-w-0 flex-col items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{day.label}</span>
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full ${
                    state === "completed"
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : state === "frozen"
                        ? "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                        : state === "today-pending"
                          ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200"
                          : "bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                  role="img"
                  aria-label={`${day.label}: ${label}`}
                  title={`${day.label}: ${label}`}
                >
                  {state === "completed" ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : null}
                  {state === "frozen" ? <Snowflake className="h-4 w-4" aria-hidden="true" /> : null}
                  {state === "today-pending" ? <Flame className="h-4 w-4" aria-hidden="true" /> : null}
                  {state === "missed" || state === "future" ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-sm leading-6 text-amber-800 dark:text-amber-200">{milestoneMessage(currentStreak)}</p>
      </div>

      {!todayCompleted && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => navigate("/courses")}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:bg-emerald-500 dark:hover:bg-emerald-400 motion-reduce:transition-none"
          >
            {currentStreak > 0 ? "Keep my streak" : "Start a streak"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}

export default StudyStreak;
