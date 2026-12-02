import { useCallback, useEffect, useState } from "react";
import useStreak from "../../../hooks/useStreak.js";
import { useProfile } from "../../../app/ProfileContext.jsx";
import { calculateXpLevel } from "../utils/levelCurve.js";
import { gamificationService } from "../services/gamificationService.js";
import { useRealtimeTables } from "../../../lib/realtime/index.js";

/**
 * Single source of truth React hook for all gamification state:
 * - Streaks (current, longest, freezeTokens, weekDays, todayCompleted)
 * - XP & Level info (xpPoints, level, xpToNextLevel, xpProgressPercent)
 * - Gems balance
 */
export function useGamification() {
  const { profile, refreshProfile } = useProfile();
  const streakState = useStreak();
  const userId = profile?.user_id || null;

  const [toast, setToast] = useState(null);

  const xpPoints = profile?.xp_points ?? 0;
  const xpLevelInfo = calculateXpLevel(xpPoints);
  const gems = profile?.gems ?? 0;

  const { refreshStreak } = streakState;

  const refreshAll = useCallback(async () => {
    await Promise.all([
      refreshProfile?.(),
      refreshStreak?.(),
    ]);
  }, [refreshProfile, refreshStreak]);

  useRealtimeTables({
    subscriptions: userId
      ? [
          { table: "profiles", filter: `user_id=eq.${userId}` },
          { table: "users_streaks", filter: `user_id=eq.${userId}` },
          { table: "streak_days", filter: `user_id=eq.${userId}` },
          { table: "xp_events", filter: `user_id=eq.${userId}` },
          { table: "quest_claims", filter: `user_id=eq.${userId}` },
          { table: "user_achievements", filter: `user_id=eq.${userId}` },
        ]
      : [],
    enabled: Boolean(userId),
    onChange: refreshAll,
    onReconnect: refreshAll,
    onRecover: refreshAll,
  });

  // Toast listener for reward and quest events
  useEffect(() => {
    const handleRewardsUpdated = (event) => {
      const { xp = 0, gems: addedGems = 0 } = event.detail || {};
      if (xp > 0 || addedGems > 0) {
        setToast({
          xp,
          gems: addedGems,
          id: Date.now(),
        });
        setTimeout(() => setToast(null), 3500);
      }
    };

    const handleQuestToast = (event) => {
      const { message } = event.detail || {};
      if (message) {
        setToast({
          message,
          id: Date.now(),
        });
        setTimeout(() => setToast(null), 4000);
      }
    };

    window.addEventListener("hyper-tutor-rewards-updated", handleRewardsUpdated);
    window.addEventListener("hyper-tutor-quest-completed-toast", handleQuestToast);
    return () => {
      window.removeEventListener("hyper-tutor-rewards-updated", handleRewardsUpdated);
      window.removeEventListener("hyper-tutor-quest-completed-toast", handleQuestToast);
    };
  }, []);

  return {
    streak: {
      currentStreak: streakState.currentStreak,
      longestStreak: streakState.longestStreak,
      freezeTokens: streakState.freezeTokens,
      weekDays: streakState.weekDays,
      todayCompleted: streakState.todayCompleted,
      loading: streakState.loading,
      error: streakState.error,
      refreshStreak: streakState.refreshStreak,
      recordActivity: streakState.recordActivity,
    },
    xp: {
      total: xpPoints,
      level: xpLevelInfo.level,
      xpInCurrentLevel: xpLevelInfo.xpInCurrentLevel,
      xpForNextLevel: xpLevelInfo.xpForNextLevel,
      xpToNextLevel: xpLevelInfo.xpToNextLevel,
      xpProgressPercent: xpLevelInfo.xpProgressPercent,
    },
    gems: {
      balance: gems,
    },
    toast,
    refreshAll,
    awardRewards: gamificationService.awardRewards,
  };
}

export default useGamification;
