import React, { useEffect, useMemo, useState } from "react";
import supabase from "../../lib/supabase";
import { toDate } from "../../lib/dates";
import LoadingCompanion from "../common/LoadingCompanion";
import StudyTrendChart from "../Progress/StudyTrendChart";
import { calculateWeeklyProgress } from "../common/weeklyProgressUtils";
import { useProfile } from "../../app/ProfileContext";
import { getDailyGoalMinutes } from "../../lib/weeklyHours";

const AnalyticsDashboard = () => {
  const [sessions, setSessions] = useState([]);
  const [trendSessions, setTrendSessions] = useState([]);
  const [status, setStatus] = useState("loading");
  const { profile } = useProfile();
  const dailyGoalHours = getDailyGoalMinutes(profile) / 60;

  useEffect(() => {
    const loadSessions = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setStatus("unauthenticated"); return; }

      const [
        { data, error },
        { data: history, error: historyError },
      ] = await Promise.all([
        supabase
          .from("Study")
          .select("id,Subject,Date,Duration")
          .eq("user_id", user.id)
          .neq("session_status", "completed"),
        supabase
          .from("study_history")
          .select("id, subject, topic, completed_at, duration_minutes")
          .eq("user_id", user.id),
      ]);

      if (error || historyError) {
        setStatus("error");
        console.error("Analytics fetch error:", error || historyError);
        return;
      }

      const historicalAsSessions = (history || []).map((item) => ({
        id: item.id,
        Subject: item.subject,
        Topic: item.topic,
        Date: item.completed_at,
        Duration: (item.duration_minutes || 0) / 60,
        isCompleted: true,
      }));

      setSessions(data || []);
      setTrendSessions([...(data || []), ...historicalAsSessions]);
      setStatus("ready");
    };
    loadSessions();
  }, []);

  const analytics = useMemo(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    const subjectTotals = sessions.reduce((result, session) => {
      const subject = session.Subject || "Uncategorised";
      result[subject] = (result[subject] || 0) + (Number.parseFloat(session.Duration) || 0);
      return result;
    }, {});
    const subjects = Object.entries(subjectTotals).map(([name, hours]) => ({ name, hours })).sort((a, b) => b.hours - a.hours).slice(0, 5);
    const plannedHours = sessions.reduce((total, session) => total + (Number.parseFloat(session.Duration) || 0), 0);
    const pastSessions = sessions.filter((session) => {
      const d = toDate(session.Date);
      return d && d <= today;
    }).length;
    return { subjects, plannedHours, pastSessions };
  }, [sessions]);
  const weeklyProgress = useMemo(() => calculateWeeklyProgress(sessions), [sessions]);

  if (status === "loading") return <div className="rounded-lg border border-gray-200/60 bg-white dark:border-slate-700/50"><LoadingCompanion message="Loading your analytics..." /></div>;
  if (status === "unauthenticated") return <div className="rounded-lg border border-gray-200/60 bg-white p-8 text-center text-gray-500 dark:border-slate-700/50">Sign in to view your analytics.</div>;
  if (status === "error") return <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-red-700">Unable to load your study analytics.</div>;

  return <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm dark:border-slate-700/50 dark:bg-slate-900/80 lg:p-5">
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="min-w-0 lg:col-span-2">
        <StudyTrendChart
          sessions={trendSessions}
          dailyGoalHours={dailyGoalHours}
          title="30-day study trend"
          subtitle="Planned hours across your recent schedule"
          plannedHoursTotal={analytics.plannedHours}
        />
      </div>
      <div className="rounded-2xl border border-slate-200/70 p-5 dark:border-slate-700/50">
        <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-slate-100">Time by subject</h2>
        {analytics.subjects.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">Create a session to see subject trends.</p>
        ) : (
          <ul className="space-y-4">
            {analytics.subjects.map((subject) => {
              const percentage = analytics.plannedHours ? Math.round((subject.hours / analytics.plannedHours) * 100) : 0;
              return (
                <li key={subject.name}>
                  <div className="mb-1.5 flex justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-semibold text-slate-700 dark:text-slate-200">{subject.name}</span>
                    <span className="shrink-0 text-slate-600 dark:text-slate-300">{subject.hours.toFixed(1)}h · {percentage}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percentage}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
    <dl className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
      {[
        [sessions.length, "Open sessions"],
        [`${analytics.plannedHours.toFixed(1)}h`, "Planned time"],
        [analytics.pastSessions, "Due so far"],
        [`${weeklyProgress.totalHours.toFixed(1)}h`, "Last 7 days"],
      ].map(([value, label]) => (
        <div key={label} className="flex flex-col-reverse rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
          <dt className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{label}</dt>
          <dd className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100">{value}</dd>
        </div>
      ))}
    </dl>
  </div>;
};

export default AnalyticsDashboard;
