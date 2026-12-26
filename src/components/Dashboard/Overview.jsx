import { useCallback, useEffect, useRef, useState } from "react";
import ContinueCard from "./ContinueCard";
import DueCardsCard from "./DueCardsCard";
import ExamCard from "./ExamCard";
import KeepsSlipping from "./KeepsSlipping";
import DashboardStatsBar from "./DashboardStatsBar";
import { MessageSquare, Sun } from "lucide-react";
import { useProfile } from "../../app/ProfileContext";
import { useGamification, QuestList } from "../../features/gamification";
import PageContainer from "../common/PageContainer";
import { useSkillMap } from "../../hooks/useSkillMap";
import { countToPractise } from "../../lib/skillMap.js";
import { hasConnection } from "../../lib/connection.js";
import FeedbackDialog from "../common/FeedbackDialog";

// These cards appear or not depending on what the student has. They are shown together, so that nothing jumps.
const CARDS = ["exam", "cards", "challenges", "slipping"];
const CARDS_WAIT_MS = 2500;
const OFFLINE_WAIT_MS = 200;

function useCardsReady() {
  const [ready, setReady] = useState(false);
  const waiting = useRef(new Set(CARDS));
  const onReady = useCallback((card) => {
    waiting.current.delete(card);
    if (!waiting.current.size) setReady(true);
  }, []);

  // One slow answer must not hide the others. Without a connection, only what is on this device can answer.
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), hasConnection() ? CARDS_WAIT_MS : OFFLINE_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  return [ready, onReady];
}

function Overview() {
  const { user, profile, isLoading: isProfileLoading } = useProfile();
  const { streak } = useGamification();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const { skills } = useSkillMap();
  const toPractise = countToPractise(skills || []);
  const hour = new Date().getHours();
  const timeOfDay = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";

  const name = (profile?.full_name || user?.user_metadata?.full_name || "").split("?")[0].trim() || (isProfileLoading ? "" : "Learner");
  const [cardsReady, onReady] = useCardsReady();

  return (
    <PageContainer maxWidth="max-w-7xl" className="space-y-5">
      <div>
        <section className="min-w-0 rounded-2xl bg-transparent py-2" aria-labelledby="dashboard-greeting-title">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1.5 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"><Sun className="h-3.5 w-3.5" />{timeOfDay}</span>
          </div>

          <div className="mt-3 flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950/50"><img src="/owl/lumo-pointing-small.webp" alt="Lumo mascot" className="h-9 w-9 object-contain" /></div>
            <h1 id="dashboard-greeting-title" className="min-w-0 text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
              Good {timeOfDay.toLowerCase()}{name && `, ${name}`}
            </h1>
          </div>

          <p className="mt-2 pl-14 text-sm text-slate-600 dark:text-slate-400">{toPractise ? `You have ${toPractise} topic${toPractise === 1 ? "" : "s"} to practise.` : "One small step today is enough."}</p>
          {(isProfileLoading || profile?.primary_goal) && <p className="mt-1 min-h-4 pl-14 text-xs text-slate-500 dark:text-slate-400">{profile?.primary_goal && <>Focus: <span className="font-semibold text-slate-700 dark:text-slate-300">{profile.primary_goal}</span></>}</p>}
        </section>

      </div>

      <ContinueCard />
      {!cardsReady && (
        <div role="status" className="space-y-5">
          <span className="sr-only">Loading your plan for today</span>
          <div className="h-28 rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-900" />
          <div className="h-80 rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-900" />
        </div>
      )}
      <div className={cardsReady ? "space-y-5" : "hidden"}>
        <ExamCard onReady={onReady} />
        <DueCardsCard onReady={onReady} />
        <QuestList onReady={onReady} />
        <div className="empty:hidden"><KeepsSlipping onReady={onReady} /></div>
        <DashboardStatsBar toPractise={toPractise} streakDays={streak.error ? null : streak.currentStreak} />
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setFeedbackOpen(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" /> Give us feedback
        </button>
      </div>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} user={user} />
    </PageContainer>
  );
}

export default Overview;
