import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useProfile } from "../../app/ProfileContext";
import { LevelRoadmap, useGamification } from "../../features/gamification";
import { useProgressData } from "../../hooks/useProgressData";
import { hoursThisWeek, summariseProgress } from "../../lib/progressStats.js";
import { getDailyGoalMinutes, getWeeklyHours } from "../../lib/weeklyHours";
import AchievementsCard from "../Dashboard/AchievementsCard";
import Leaderboard from "../Dashboard/Leaderboard";
import StudyStreak from "../Dashboard/StudyStreak";
import ProgressMascot from "../mascot/ProgressMascot";
import Card from "../common/Card";
import PageContainer from "../common/PageContainer";
import PageHeader from "../common/PageHeader";
import SkillMap from "./SkillMap";
import StudyTime from "./StudyTime";
import WeeklyGoalCard from "./WeeklyGoalCard";

const placeholder = "rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-900";

function Progress() {
  const navigate = useNavigate();
  const { profile } = useProfile();
  const { xp, gems, streak } = useGamification();
  const { status, sessions, resourceCount, retry } = useProgressData();
  const allTime = useMemo(() => summariseProgress(sessions), [sessions]);
  const weekHours = useMemo(() => hoursThisWeek(sessions), [sessions]);
  const weeklyGoalHours = getWeeklyHours(profile);

  if (status === "unauthenticated") return <PageContainer maxWidth="max-w-6xl"><p className="text-slate-600 dark:text-slate-300">Sign in to view your progress.</p></PageContainer>;

  return (
    <PageContainer maxWidth="max-w-6xl">
      <PageHeader title="Progress" description="What you know, and how steadily you study." />

      <div className="space-y-6">
        {status === "loading" && <div role="status" className={`h-[230px] ${placeholder}`}><span className="sr-only">Loading your study time</span></div>}
        {status === "error" && (
          <Card role="alert" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">We couldn&apos;t load your study time</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Check your connection and try again.</p>
            </div>
            <button type="button" onClick={retry} className="min-h-11 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">Try again</button>
          </Card>
        )}
        {status === "ready" && <WeeklyGoalCard hours={weekHours} goalHours={weeklyGoalHours} upcoming={allTime.upcoming} unfinished={allTime.unfinished} />}

        <SkillMap />

        {status === "loading" && <div className={`h-[1000px] ${placeholder}`} />}
        {status === "ready" && <StudyTime sessions={sessions} resourceCount={resourceCount} dailyGoalHours={getDailyGoalMinutes(profile) / 60} weeklyGoalHours={weeklyGoalHours} />}

        <StudyStreak
          currentStreak={streak.currentStreak}
          longestStreak={streak.longestStreak}
          todayCompleted={streak.todayCompleted}
          freezeTokens={streak.freezeTokens}
          weekDays={streak.weekDays}
          loading={streak.loading}
          error={streak.error}
          onRetry={streak.refreshStreak}
        />

        <LevelRoadmap />

        <Card as="section" aria-labelledby="gems-title">
          <div className="max-w-[55%]">
            <h2 id="gems-title" className="font-semibold text-slate-900 dark:text-white">Your gems</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Finish study sessions and daily quests to earn more.</p>
          </div>
          <ProgressMascot
            completion={(weekHours / weeklyGoalHours) * 100}
            completedSessions={allTime.finished}
            gems={gems.balance}
            level={xp.level}
            onVisitShop={() => navigate("/Shop")}
          />
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <AchievementsCard />
          <Leaderboard />
        </div>
      </div>
    </PageContainer>
  );
}

export default Progress;
