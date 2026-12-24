import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Check,
  ChevronRight,
  CircleHelp,
  Clock,
  Layers3,
  Loader2,
  RotateCcw,
  Rocket,
  Sparkles,
  Star,
  Target,
  Trophy,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toDate, toTime } from "../../../lib/dates";
import { useProfile } from "../../../app/ProfileContext.jsx";
import { DailyGoalRing } from "./DailyGoalRing.jsx";
import { useGamification } from "../hooks/useGamification.js";
import { gamificationService } from "../services/gamificationService.js";

function GemIcon({ className = "h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M6.5 3h11L21 9l-9 12L3 9l3.5-6Z" fill="currentColor" />
      <path d="M6.5 3 12 9l5.5-6M3 9h18M9.5 9 12 21l2.5-12" stroke="white" strokeOpacity="0.45" strokeWidth="0.6" strokeLinejoin="round" />
    </svg>
  );
}

function formatResetTime(isoString) {
  if (!isoString) return "Resets in 3:00 AM";
  const date = toDate(isoString);
  if (!date) return "Resets in 3:00 AM";

  const now = new Date();
  const diffMs = toTime(date) - toTime(now);
  const localTimeString = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  if (diffMs <= 0) return `Resets in ${localTimeString}`;

  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  if (diffHours >= 24) {
    const days = Math.floor(diffHours / 24);
    const hours = diffHours % 24;
    return `Resets in ${days}d ${hours}h`;
  }

  return `Resets in ${diffHours}h ${diffMins}m`;
}

const QUEST_PRESENTATION = {
  focus_sessions: {
    Icon: Target,
    iconClasses: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    unit: "sessions",
    linkLabel: "Choose a course to start a focus session",
  },
  flashcards_reviewed: {
    Icon: Layers3,
    iconClasses: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
    unit: "cards",
    linkLabel: "Choose a course to review flashcards",
  },
  quiz_passes: {
    Icon: Star,
    iconClasses: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
    unit: "quizzes passed",
    linkLabel: "Choose a course to take a quiz",
  },
};

function getProgressPercent(progress, target, completed) {
  if (completed) return 100;
  if (target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((progress / target) * 100)));
}

function QuestProgressBar({ label, percent, heightClass = "h-2" }) {
  return (
    <div
      className={`${heightClass} w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-[width] duration-500 motion-reduce:transition-none dark:from-emerald-500 dark:to-emerald-400"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function ChallengeSkeleton() {
  return (
    <div className="space-y-4" aria-label="Loading challenges">
      <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-100 to-emerald-100 dark:border-slate-700 dark:from-slate-800 dark:to-emerald-950" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(17rem,3fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-4 h-5 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
          <div className="grid gap-3 md:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="flex min-h-[220px] animate-pulse flex-col justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div>
                  <div className="mb-4 h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-700" />
                  <div className="mb-2 h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="h-8 rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        </div>
        <div className="min-h-[220px] animate-pulse rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-6 h-5 w-36 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-24 w-24 rounded-full bg-slate-100 dark:bg-slate-800" />
        </div>
      </div>
    </div>
  );
}

export function QuestList({ currentMinutes = 0, targetMinutes = 30 }) {
  const { refreshProfile } = useProfile();
  const { xp } = useGamification();
  const [questData, setQuestData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [claimingKey, setClaimingKey] = useState(null);

  const fetchQuests = useCallback(async () => {
    setIsLoading(true);
    setError("");

    try {
      await gamificationService.checkAndClaimQuests(refreshProfile);
      const { data, error: fetchErr } = await gamificationService.getMyQuests();
      if (fetchErr) {
        setError(fetchErr.message || "Failed to load challenges.");
      } else {
        setQuestData(data || null);
      }
    } catch (fetchError) {
      console.error("Unable to load challenges:", fetchError);
      setError(fetchError?.message || "Failed to load challenges.");
    } finally {
      setIsLoading(false);
    }
  }, [refreshProfile]);

  useEffect(() => {
    fetchQuests();

    const handleQuestsUpdated = () => {
      gamificationService.getMyQuests().then(({ data, error: fetchErr }) => {
        if (!fetchErr && data) setQuestData(data);
      });
    };

    window.addEventListener("hyper-tutor-quests-updated", handleQuestsUpdated);
    window.addEventListener("hyper-tutor-check-quests", fetchQuests);
    window.addEventListener("hyper-tutor-session-completed", fetchQuests);

    return () => {
      window.removeEventListener("hyper-tutor-quests-updated", handleQuestsUpdated);
      window.removeEventListener("hyper-tutor-check-quests", fetchQuests);
      window.removeEventListener("hyper-tutor-session-completed", fetchQuests);
    };
  }, [fetchQuests]);

  const handleClaim = async (key) => {
    if (!key || claimingKey) return;
    setClaimingKey(key);
    setError("");

    try {
      const { data, error: claimErr } = await gamificationService.claimQuest(key);
      if (claimErr) {
        setError(claimErr.message || "Failed to claim challenge reward.");
      } else if (data?.error) {
        setError(data.error);
      } else {
        if (typeof refreshProfile === "function") await refreshProfile();
        const { data: updatedData, error: updateErr } = await gamificationService.getMyQuests();
        if (updateErr) {
          setError(updateErr.message || "Reward claimed, but challenges could not be refreshed.");
        } else if (updatedData) {
          setQuestData(updatedData);
        }
      }
    } catch (claimError) {
      console.error("Unable to claim challenge reward:", claimError);
      setError(claimError?.message || "Failed to claim challenge reward.");
    } finally {
      setClaimingKey(null);
    }
  };

  const questsList = Array.isArray(questData?.quests) ? questData.quests : [];
  const dailyQuests = questsList
    .filter((quest) => quest.kind === "daily")
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const weeklyQuest = questsList.find((quest) => quest.kind === "weekly");
  const dailyResetLabel = formatResetTime(questData?.daily_resets_at);
  const weeklyResetLabel = formatResetTime(questData?.weekly_resets_at);
  const levelXp = Math.max(0, Number(xp.xpInCurrentLevel) || 0);
  const levelTarget = Math.max(0, Number(xp.xpForNextLevel) || 0);
  const levelPercent = getProgressPercent(levelXp, levelTarget, false);

  return (
    <section className="space-y-4 pb-6 sm:space-y-5 sm:pb-8" aria-labelledby="daily-quests-heading">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="daily-quests-heading" className="text-base font-bold text-slate-900 dark:text-slate-100">
              Daily quests &amp; challenges
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">Small wins earn XP and gems</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <Clock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <span>{dailyResetLabel}</span>
              <span aria-hidden="true" className="mx-0.5 text-slate-400 dark:text-slate-500">·</span>
              <span>{dailyQuests.filter((quest) => quest.completed).length}/{dailyQuests.length} done</span>
            </div>
          </div>
        </div>
        <div className="w-full md:max-w-[350px]">
          <DailyGoalRing currentMinutes={currentMinutes} targetMinutes={targetMinutes} />
        </div>
      </div>

      {isLoading && !questData ? (
        <ChallengeSkeleton />
      ) : error ? (
        <div className="flex flex-col gap-4" role="alert">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 shadow-sm dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-100">
            <div className="flex min-w-0 items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchQuests}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-rose-700 px-3 text-xs font-bold text-white transition-colors hover:bg-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:bg-rose-600 dark:hover:bg-rose-500 dark:focus-visible:ring-offset-slate-900 motion-reduce:transition-none"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
            </button>
          </div>
        </div>
      ) : (
        <>
          {weeklyQuest && (
            <section
              className={`relative overflow-hidden rounded-2xl border bg-gradient-to-r from-white via-white to-emerald-100 p-4 shadow-sm transition-transform hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/70 sm:px-5 ${
                weeklyQuest.completed
                  ? "border-emerald-400 dark:border-emerald-700"
                  : "border-slate-200 dark:border-slate-700"
              }`}
              aria-label="Weekly challenge"
            >
              <div
                className="pointer-events-none absolute -right-7 -top-10 hidden h-36 w-36 rounded-full bg-emerald-200/50 dark:bg-emerald-900/30 md:block"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-14 right-14 hidden h-28 w-52 rounded-[50%] bg-emerald-200/40 dark:bg-emerald-900/25 md:block"
                aria-hidden="true"
              />
              <div className="relative flex min-w-0 flex-col gap-4 md:min-h-[96px] md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm dark:bg-emerald-500">
                    <Trophy className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1 md:pr-20">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-emerald-800 dark:text-emerald-300">Weekly Challenge</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200">
                        <Clock className="h-3 w-3" aria-hidden="true" /> {weeklyResetLabel}
                      </span>
                    </div>
                    <h3 className="mt-1 break-words text-lg font-extrabold leading-tight text-slate-900 dark:text-white sm:text-xl">
                      {weeklyQuest.title}
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-700 dark:text-slate-300">{weeklyQuest.description}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3 md:absolute md:right-24 md:top-1">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-200">
                    <Star className="h-3.5 w-3.5 fill-current text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    +{weeklyQuest.xp || 0} XP
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-50 px-2 py-1 text-xs font-bold text-sky-800 dark:bg-sky-950/70 dark:text-sky-200">
                    <GemIcon /> +{weeklyQuest.gems || 0}
                  </span>
                </div>

                <div className="pointer-events-none absolute bottom-1 right-1 hidden h-[90px] w-[90px] items-center justify-center md:flex" aria-hidden="true">
                  <Sparkles className="absolute right-2 top-1 h-4 w-4 text-amber-500 dark:text-amber-300" />
                  <Sparkles className="absolute left-2 top-5 h-3.5 w-3.5 text-emerald-500 dark:text-emerald-300" />
                  <Trophy className="relative h-16 w-16 fill-amber-400 text-amber-600 dark:fill-amber-500 dark:text-amber-300" />
                </div>

                <div className="min-w-0 flex-1 md:max-w-[300px] md:pr-20">
                  {(() => {
                    const progress = Math.max(0, Number(weeklyQuest.progress) || 0);
                    const target = Math.max(0, Number(weeklyQuest.target) || 0);
                    const percent = getProgressPercent(progress, target, weeklyQuest.completed);
                    return (
                      <>
                        <QuestProgressBar label={`${weeklyQuest.title} progress`} percent={percent} heightClass="h-[10px]" />
                        <div className="mt-1 flex items-center justify-between gap-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <span>{progress} / {target} mins</span>
                          {weeklyQuest.completed && (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap text-emerald-800 dark:text-emerald-300">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
                            </span>
                          )}
                        </div>
                      </>
                    );
                  })()}
                  {weeklyQuest.completed && !weeklyQuest.claimed && (
                    <button
                      type="button"
                      onClick={() => handleClaim(weeklyQuest.key)}
                      disabled={claimingKey === weeklyQuest.key}
                      className="mt-2 inline-flex min-h-10 items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 dark:focus-visible:ring-offset-slate-900 motion-reduce:transition-none"
                    >
                      {claimingKey === weeklyQuest.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                      Claim Rewards
                    </button>
                  )}
                  {weeklyQuest.claimed && (
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" /> Claimed
                    </span>
                  )}
                </div>
              </div>
            </section>
          )}

          {!dailyQuests.length && !weeklyQuest ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm font-medium text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              No challenges right now
            </div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(17rem,3fr)]">
              <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-5" aria-labelledby="study-challenges-heading">
                <header className="mb-4 flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <h3 id="study-challenges-heading" className="text-sm font-extrabold tracking-wide text-slate-900 dark:text-white">
                    STUDY CHALLENGES
                  </h3>
                </header>

                {dailyQuests.length ? (
                  <div className="grid gap-3 md:grid-cols-3">
                    {dailyQuests.map((quest) => {
                      const presentation = QUEST_PRESENTATION[quest.metric] || {
                        Icon: CircleHelp,
                        iconClasses: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                        unit: "",
                        linkLabel: `Choose a course for ${quest.title}`,
                      };
                      const { Icon } = presentation;
                      const progress = Math.max(0, Number(quest.progress) || 0);
                      const target = Math.max(0, Number(quest.target) || 0);
                      const percent = getProgressPercent(progress, target, quest.completed);
                      const hasClaim = quest.completed && !quest.claimed;
                      const isClaiming = claimingKey === quest.key;

                      return (
                        <article
                          key={quest.key}
                          className={`flex min-h-[220px] min-w-0 flex-col rounded-xl border p-3.5 shadow-sm transition-[transform,border-color,box-shadow] hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none sm:p-4 ${
                            quest.completed
                              ? "border-emerald-400 bg-white dark:border-emerald-700 dark:bg-slate-900"
                              : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                          }`}
                        >
                          <Link
                            to="/courses"
                            aria-label={presentation.linkLabel}
                            className="group min-w-0 flex-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-emerald-400 dark:focus-visible:ring-offset-slate-900"
                          >
                            <div className="flex min-w-0 items-start gap-2.5">
                              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${presentation.iconClasses}`}>
                                <Icon className="h-5 w-5" aria-hidden="true" />
                              </span>
                              <span className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                                {quest.completed
                                  ? <Check className="h-4 w-4" aria-hidden="true" />
                                  : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
                              </span>
                            </div>
                            <h4 className="mt-3 line-clamp-2 text-sm font-bold leading-5 text-slate-900 dark:text-white">
                              {quest.title}
                            </h4>
                            <p className="mt-1 line-clamp-2 min-h-9 text-xs leading-[18px] text-slate-600 dark:text-slate-300">
                              {quest.description}
                            </p>
                          </Link>

                          <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                            <div className="flex min-w-0 items-center justify-between gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              <span className="min-w-0 truncate">
                                {progress} / {target}{presentation.unit ? ` ${presentation.unit}` : ""}
                              </span>
                              <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                                <span className="text-emerald-800 dark:text-emerald-300">+{quest.xp || 0} XP</span>
                                <span className="inline-flex items-center gap-0.5 text-slate-700 dark:text-slate-200">
                                  <GemIcon className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" /> +{quest.gems || 0}
                                </span>
                              </span>
                            </div>
                            <div className="mt-2">
                              <QuestProgressBar label={`${quest.title} progress`} percent={percent} />
                            </div>
                            {quest.completed && (
                              <div className="mt-2 flex min-h-8 items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
                                </span>
                                {quest.claimed ? (
                                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Claimed</span>
                                ) : hasClaim ? (
                                  <button
                                    type="button"
                                    onClick={() => handleClaim(quest.key)}
                                    disabled={isClaiming}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 dark:focus-visible:ring-offset-slate-900 motion-reduce:transition-none"
                                  >
                                    {isClaiming ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
                                    Claim
                                  </button>
                                ) : null}
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
                    No challenges right now
                  </p>
                )}
              </section>

              <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-transform hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900 sm:p-5" aria-labelledby="your-progress-heading">
                <header className="mb-5 flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <h3 id="your-progress-heading" className="text-sm font-extrabold tracking-wide text-slate-900 dark:text-white">
                    YOUR PROGRESS
                  </h3>
                </header>
                <div className="flex min-w-0 items-center gap-4">
                  <div className="relative h-24 w-24 shrink-0">
                    <svg className="h-24 w-24 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                      <circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" strokeWidth="10" className="text-slate-200 dark:text-slate-700" />
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="10"
                        strokeDasharray={2 * Math.PI * 40}
                        strokeDashoffset={(2 * Math.PI * 40) * (1 - levelPercent / 100)}
                        strokeLinecap="round"
                        className="text-emerald-600 transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none dark:text-emerald-400"
                      />
                    </svg>
                    <div
                      className="absolute inset-0 flex items-center justify-center text-xl font-extrabold text-slate-900 dark:text-white"
                      role="progressbar"
                      aria-label="Current level XP progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={levelPercent}
                    >
                      {levelPercent}%
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Total Progress</p>
                    <p className="mt-1 break-words text-lg font-extrabold text-slate-900 dark:text-white">
                      {levelXp} / {levelTarget} XP
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">Current level</p>
                  </div>
                </div>
                <div className="mt-5 flex items-center gap-3 rounded-xl bg-emerald-50 p-3.5 dark:bg-emerald-950/50">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                    <Rocket className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">Keep studying!</p>
                    <p className="text-xs leading-5 text-emerald-800 dark:text-emerald-300">Great things are possible.</p>
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default QuestList;
