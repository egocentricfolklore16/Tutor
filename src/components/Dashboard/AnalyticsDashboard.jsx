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
          .select("id,Subject,Date,Duration,Status")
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

  return <div className="rounded-lg border border-gray-200/60 bg-white p-4 shadow-sm dark:border-slate-700/50 lg:p-5">
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <StudyTrendChart
          sessions={trendSessions}
          dailyGoalHours={dailyGoalHours}
          title="30-day study trend"
          subtitle="Planned hours across your recent schedule"
          plannedHoursTotal={analytics.plannedHours}
        />
      </div>
      <div className="rounded-lg border border-gray-200/60 p-5 dark:border-slate-700/50"><h2 className="mb-4 text-lg font-semibold text-gray-900">Time by subject</h2>{analytics.subjects.length === 0 ? <p className="text-sm text-gray-500">Create a session to see subject trends.</p> : <div className="space-y-4">{analytics.subjects.map((subject, index) => { const percentage = analytics.plannedHours ? Math.round(subject.hours / analytics.plannedHours * 100) : 0; return <div key={subject.name}><div className="mb-1 flex justify-between text-sm"><span className="font-medium text-gray-700">{subject.name}</span><span className="text-gray-500">{subject.hours.toFixed(1)}h</span></div><div className="h-2 rounded-full bg-gray-100"><div className={`h-2 rounded-full ${index === 0 ? "bg-red-400" : index === 1 ? "bg-orange-400" : "bg-green-400"}`} style={{ width: `${percentage}%` }} /></div></div>; })}</div>}</div>
    </div>
    <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">{[[sessions.length, "Sessions", "total", "accent-card-chat"], [`${analytics.plannedHours.toFixed(1)}h`, "Planned time", "all", "accent-card-plan"], [analytics.pastSessions, "Past sessions", "count", "accent-card-read"], [weeklyProgress.totalHours.toFixed(1), "This week", "hours", "accent-card-track"]].map(([value, label, suffix, color], index) => <div key={label} className={`rounded-lg border border-gray-200/50 dark:border-slate-700/50 p-4 text-center shadow-sm transition duration-300 hover:rotate-0 hover:-translate-y-0.5 hover:shadow-md ${index % 2 === 0 ? "rotate-1" : "-rotate-1"} ${color}`}><div className="text-2xl font-bold text-gray-900">{value}</div><div className="text-sm text-gray-600">{label}</div><div className="mt-1 text-xs uppercase text-gray-400">{suffix}</div></div>)}</div>
  </div>;
};

export default AnalyticsDashboard;
