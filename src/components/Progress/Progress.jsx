import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { BookOpen, CalendarCheck, Clock3, Library, Target } from "lucide-react";
import supabase, { getSignedInUser } from "../../lib/supabase";
import LoadingCompanion from "../common/LoadingCompanion";
import PageContainer from "../common/PageContainer";
import AchievementsCard from "../Dashboard/AchievementsCard";
import Leaderboard from "../Dashboard/Leaderboard";
import StudyStreak from "../Dashboard/StudyStreak";
import Card from "../common/Card";
import PageHeader from "../common/PageHeader";
import { summariseProgress } from "../../lib/progressStats.js";
import SkillMap from "./SkillMap";
import { useNavigate } from "react-router-dom";
import { useGamification, LevelRoadmap, LEVEL_MILESTONES } from "../../features/gamification";
import { useProfile } from "../../app/ProfileContext";
import { getDailyGoalMinutes } from "../../lib/weeklyHours";
import ProgressMascot from "../mascot/ProgressMascot";

// The chart code is large and the chart is far down the page, so it must not hold up the rest.
const StudyTrendChart = lazy(() => import("./StudyTrendChart"));

function Progress() {
  const navigate = useNavigate();
  const { profile } = useProfile();
  const { xp, gems, streak, refreshAll } = useGamification();
  const [sessions, setSessions] = useState([]);
  const [resourceCount, setResourceCount] = useState(0);
  const [status, setStatus] = useState("loading");

  const dailyGoalHours = useMemo(() => getDailyGoalMinutes(profile) / 60, [profile]);

  useEffect(() => {
    const loadProgress = async () => {
      const { data: { user } } = await getSignedInUser();
      if (!user) { setStatus("unauthenticated"); return; }

      const [
        { data: sessionData, error: sessionError },
        { data: historyData, error: historyError },
        { count, error: resourceError }
      ] = await Promise.all([
        supabase.from("Study").select("id, Subject, Topic, Date, Duration").eq("user_id", user.id).neq("session_status", "completed"),
        supabase.from("study_history").select("id, subject, topic, completed_at, duration_minutes").eq("user_id", user.id),
        supabase.from("session_resources").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      ]);
      if (sessionError || historyError || resourceError) { setStatus("error"); return; }

      const historicalAsSessions = (historyData || []).map((h) => ({
        id: h.id,
        Subject: h.subject,
        Topic: h.topic,
        Date: h.completed_at,
        Duration: (h.duration_minutes || 0) / 60,
        isCompleted: true,
      }));

      setSessions([...(sessionData || []), ...historicalAsSessions]);
      setResourceCount(count || 0);

      setStatus("ready");
    };
    loadProgress();
  }, []);

  const analytics = useMemo(() => summariseProgress(sessions), [sessions]);

  if (status === "loading") return <LoadingCompanion message="Loading progress..." />;
  if (status === "unauthenticated") return <div className="p-8 text-slate-500">Sign in to view your progress.</div>;
  if (status === "error") return <div role="alert" className="m-8 rounded-lg bg-red-50 p-6 text-red-700 shadow-surface">Unable to load your progress. Please refresh the page to try again.</div>;

  const { completionRate } = analytics;
  const cards = [
    [Clock3, `${analytics.completedHours.toFixed(1)}h`, "Time completed", "text-indigo-600"],
    [CalendarCheck, analytics.completedSessions, "Sessions completed", "text-emerald-600"],
    [Target, `${completionRate}%`, "Plan completion", "text-orange-600"],
    [Library, resourceCount, "Resources collected", "text-rose-600"],
  ];

  return (
    <PageContainer maxWidth="max-w-6xl">
        <PageHeader title="Progress" description="What you know, and how steadily you study." />

        <SkillMap />

        <div className="mb-6">
          <StudyStreak
            currentStreak={streak.currentStreak}
            longestStreak={streak.longestStreak}
            todayCompleted={streak.todayCompleted}
            freezeTokens={streak.freezeTokens}
            weekDays={streak.weekDays}
            activeFriendStreaks={profile?.active_friend_streaks ?? 0}
            loading={streak.loading}
            error={streak.error}
            onRetry={streak.refreshStreak}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map(([Icon, value, label, color]) => <Card key={label}><Icon className={`mb-4 h-5 w-5 ${color}`} /><p className="text-2xl font-bold text-slate-900 dark:text-white">{value}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{label}</p></Card>)}
        </div>

        <div className="mt-6 grid gap-6">
          <div className="min-w-0">
            <LevelRoadmap
              level={xp.level}
              totalXp={xp.total}
              xpInLevel={xp.xpInCurrentLevel}
              xpForLevel={xp.xpForNextLevel}
              milestones={LEVEL_MILESTONES}
              onRetry={refreshAll}
            />
          </div>
          <Card className="flex flex-col justify-between">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Study Gem Balance</h2>
              <p className="mt-1 text-xs text-slate-500">Earn gems through daily goals, quests, and streak milestones.</p>
            </div>
            <ProgressMascot
              completion={completionRate}
              completedSessions={analytics.completedSessions}
              gems={gems.balance}
              level={xp.level}
              onVisitShop={() => navigate("/Shop")}
            />
          </Card>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <section className="min-w-0 lg:col-span-2">
            <Suspense fallback={<div className="h-[533px] rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-900 sm:h-[483px]" />}>
            <StudyTrendChart
              sessions={sessions}
              dailyGoalHours={dailyGoalHours}
              title="30-day study trend"
              subtitle="Planned hours across your recent schedule"
              plannedHoursTotal={analytics.plannedHours}
            />
            </Suspense>
          </section>
          <Card as="section"><h2 className="font-semibold text-slate-900 dark:text-white">Consistency snapshot</h2><div className="mt-5 space-y-5"><div><div className="flex justify-between text-sm"><span className="text-slate-500">Study days</span><strong className="text-slate-800 dark:text-slate-200">{analytics.studyDays}</strong></div><div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-emerald-400" style={{ width: `${Math.min(analytics.studyDays / 30 * 100, 100)}%` }} /></div></div><div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800/60 pt-4"><span className="text-slate-500">Upcoming sessions</span><strong className="text-slate-800 dark:text-slate-200">{analytics.upcoming}</strong></div><div className="flex items-center justify-between"><span className="text-slate-500">Subjects explored</span><strong className="text-slate-800 dark:text-slate-200">{analytics.subjects}</strong></div></div></Card>
        </div>

        <Card as="section" className="mt-6"><div className="mb-5 flex items-center gap-2"><BookOpen className="h-5 w-5 text-indigo-600" /><div><h2 className="font-semibold text-slate-900 dark:text-white">Time investment by subject</h2><p className="mt-1 text-sm text-slate-500">Where your planned study time is going</p></div></div>{analytics.topSubjects.length === 0 ? <p className="text-sm text-slate-500">Create courses to see subject progress.</p> : <div className="grid gap-4 md:grid-cols-2">{analytics.topSubjects.map(([subject, hours]) => <div key={subject}><div className="mb-1 flex justify-between gap-3 text-sm"><span className="truncate font-medium text-slate-700 dark:text-slate-300">{subject}</span><span className="shrink-0 text-slate-500">{hours.toFixed(1)}h</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-indigo-400" style={{ width: `${analytics.plannedHours ? hours / analytics.plannedHours * 100 : 0}%` }} /></div></div>)}</div>}</Card>

        <section className="mt-6 grid gap-6 lg:grid-cols-2" aria-label="Achievements and leaderboard">
          <AchievementsCard />
          <Leaderboard />
        </section>
    </PageContainer>
  );
}

export default Progress;
