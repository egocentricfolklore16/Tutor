import { useCallback, useEffect, useState } from "react";
import supabase from "../lib/supabase.js";
import { getUserTimeZone } from "../lib/streaks.js";
import { useRealtimeTables } from "../lib/realtime/index.js";

const WEEK_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * Calculates local YYYY-MM-DD string for a given date taking into account timezone and 3am cutoff.
 */
export function getLocalCutoffDate(date = new Date(), timeZone = getUserTimeZone(), cutoffHour = 3) {
  try {
    const tzDateStr = date.toLocaleString("en-US", { timeZone });
    const localDate = new Date(tzDateStr);
    if (localDate.getHours() < cutoffHour) {
      localDate.setDate(localDate.getDate() - 1);
    }
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, "0");
    const day = String(localDate.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  } catch {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    const day = String(date.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
}

/**
 * Computes the 7 Sunday-through-Saturday dates for the current week containing today (under cutoff).
 */
export function getCurrentWeekDays(todayCutoffStr) {
  const todayParts = todayCutoffStr.split("-").map(Number);
  // Construct UTC date object representing local midnight
  const todayObj = new Date(Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]));
  const dayOfWeek = todayObj.getUTCDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat

  const weekDays = [];
  for (let i = 0; i < 7; i++) {
    const diff = i - dayOfWeek;
    const dayObj = new Date(todayObj);
    dayObj.setUTCDate(todayObj.getUTCDate() + diff);

    const year = dayObj.getUTCFullYear();
    const month = String(dayObj.getUTCMonth() + 1).padStart(2, "0");
    const day = String(dayObj.getUTCDate()).padStart(2, "0");
    const dateStr = `${year}-${month}-${day}`;

    weekDays.push({
      dateStr,
      label: WEEK_LABELS[i],
      dayIndex: i,
      isToday: dateStr === todayCutoffStr,
      isPast: dateStr < todayCutoffStr,
      isFuture: dateStr > todayCutoffStr,
    });
  }
  return weekDays;
}

/**
 * Resolves whether a streak is stale given last active/completed date, today's cutoff date, and freeze tokens.
 */
export function resolveStaleDisplayStreak(curStreak, activeOrCompleted, todayCutoffStr, freezes) {
  if (!activeOrCompleted) return 0;
  let displayStreak = curStreak;
  const anchorParts = activeOrCompleted.split("-").map(Number);
  const anchorUtc = new Date(Date.UTC(anchorParts[0], anchorParts[1] - 1, anchorParts[2]));
  const todayParts = todayCutoffStr.split("-").map(Number);
  const todayUtc = new Date(Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]));
  const diffDays = Math.round((todayUtc - anchorUtc) / 86400000);
  if (diffDays > 2 || (diffDays === 2 && freezes === 0)) {
    displayStreak = 0;
  }
  return displayStreak;
}

/**
 * Computes status and visual state for each day in baseWeek.
 */
export function computeWeekDays(baseWeek, statusByDate = {}, todayCutoffStr, activeOrCompleted) {
  const isTodayCompleted = statusByDate[todayCutoffStr] === "completed" || activeOrCompleted === todayCutoffStr;

  return baseWeek.map((day) => {
    let state = "missed";
    const dayStatus = statusByDate[day.dateStr];

    if (dayStatus === "completed") {
      state = "completed";
    } else if (dayStatus === "frozen") {
      state = "frozen";
    } else if (day.isToday) {
      state = isTodayCompleted ? "completed" : "today-pending";
    } else if (day.isFuture) {
      state = "future";
    } else {
      state = "missed";
    }

    return {
      ...day,
      state,
      status: dayStatus || (state === "completed" ? "completed" : null),
    };
  });
}

// The header, the page and the challenges all show the streak. They share one set of requests.
const MOUNT_SHARE_MS = 10_000;
const REFRESH_SHARE_MS = 100;
let latest = null;

async function requestStreak(userId) {
  const { data: anchoredTimezone, error: timezoneError } = await supabase.rpc("get_user_streak_timezone");
  if (timezoneError) throw timezoneError;

  const todayCutoffStr = getLocalCutoffDate(new Date(), anchoredTimezone || getUserTimeZone(), 3);
  const baseWeek = getCurrentWeekDays(todayCutoffStr);
  const startDate = baseWeek[0].dateStr;
  const endDate = baseWeek[6].dateStr;

  const [streakResult, streakDaysResult, trackingResult] = await Promise.all([
    supabase
      .from("users_streaks")
      .select("current_streak, longest_streak, freeze_tokens_available, freeze_tokens, last_active_date, last_completed_date")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("streak_days")
      .select("local_date, status")
      .eq("user_id", userId)
      .gte("local_date", startDate)
      .lte("local_date", endDate),
    supabase
      .from("daily_session_tracking")
      .select("activity_date, sessions_completed")
      .eq("user_id", userId)
      .gte("activity_date", startDate)
      .lte("activity_date", endDate),
  ]);
  if (streakResult.error && streakResult.error.code !== "PGRST116") throw streakResult.error;
  if (streakDaysResult.error) throw streakDaysResult.error;
  if (trackingResult.error) throw trackingResult.error;
  return { todayCutoffStr, baseWeek, streakRow: streakResult.data, streakDays: streakDaysResult.data, tracking: trackingResult.data };
}

/** Uses a request that started less than `shareMs` ago, or starts one. A failed request is never reused. */
export function shareRequest(userId, shareMs, request = requestStreak, now = Date.now()) {
  if (latest?.userId === userId && now - latest.startedAt < shareMs) return latest.promise;
  const entry = { userId, startedAt: now, promise: request(userId) };
  latest = entry;
  entry.promise.catch(() => { if (latest === entry) latest = null; });
  return entry.promise;
}

export function useStreak() {
  const [realtimeUserId, setRealtimeUserId] = useState(null);
  const [currentStreak, setCurrentStreak] = useState(null);
  const [longestStreak, setLongestStreak] = useState(null);
  const [freezeTokens, setFreezeTokens] = useState(0);
  const [lastCompletedDate, setLastCompletedDate] = useState(null);
  const [lastActiveDate, setLastActiveDate] = useState(null);
  const [weekDays, setWeekDays] = useState([]);
  const [todayCompleted, setTodayCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // A refresh keeps the last streak on screen until the new one arrives.
  const loadStreak = useCallback(async (shareMs) => {
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        setCurrentStreak(0);
        setLongestStreak(0);
        setFreezeTokens(0);
        setLastCompletedDate(null);
        setLastActiveDate(null);
        setWeekDays([]);
        setTodayCompleted(false);
        return;
      }

      const userId = session.user.id;
      const { todayCutoffStr, baseWeek, streakRow, streakDays, tracking } = await shareRequest(userId, shareMs);

      const curStreak = streakRow?.current_streak ?? 0;
      const longStreak = streakRow?.longest_streak ?? 0;
      const freezes = streakRow?.freeze_tokens_available ?? streakRow?.freeze_tokens ?? 0;
      const lastActive = streakRow?.last_completed_date || streakRow?.last_active_date || null;

      // Stale streak resolution check
      const displayStreak = resolveStaleDisplayStreak(curStreak, lastActive, todayCutoffStr, freezes);

      setCurrentStreak(displayStreak);
      setLongestStreak(longStreak);
      setFreezeTokens(freezes);
      setLastCompletedDate(lastActive);
      setLastActiveDate(lastActive);

      const statusByDate = {};
      (streakDays || []).forEach((row) => {
        statusByDate[row.local_date] = row.status;
      });

      // Daily tracking fallback for completed status if sessions > 0
      (tracking || []).forEach((row) => {
        if (row.sessions_completed > 0 && !statusByDate[row.activity_date]) {
          statusByDate[row.activity_date] = "completed";
        }
      });

      // If last_active_date is in range, mark it completed as well
      if (lastActive && statusByDate[lastActive] !== "frozen") {
        statusByDate[lastActive] = "completed";
      }

      // Backfill active streak dates contiguous from lastActive backwards for displayStreak days
      if (displayStreak > 0 && lastActive) {
        const anchorParts = lastActive.split("-").map(Number);
        const anchorDate = new Date(Date.UTC(anchorParts[0], anchorParts[1] - 1, anchorParts[2]));
        for (let i = 0; i < displayStreak; i++) {
          const d = new Date(anchorDate);
          d.setUTCDate(anchorDate.getUTCDate() - i);
          const year = d.getUTCFullYear();
          const month = String(d.getUTCMonth() + 1).padStart(2, "0");
          const day = String(d.getUTCDate()).padStart(2, "0");
          const streakDateStr = `${year}-${month}-${day}`;
          if (statusByDate[streakDateStr] !== "frozen") {
            statusByDate[streakDateStr] = "completed";
          }
        }
      }

      const isTodayCompleted = statusByDate[todayCutoffStr] === "completed" || lastActive === todayCutoffStr;
      setTodayCompleted(Boolean(isTodayCompleted));

      const computedWeekDays = computeWeekDays(baseWeek, statusByDate, todayCutoffStr, lastActive);

      setWeekDays(computedWeekDays);
      setError(null);
    } catch (err) {
      console.error("Error fetching streak data:", err);
      setCurrentStreak(null);
      setLongestStreak(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);
  const fetchStreakData = useCallback(() => loadStreak(REFRESH_SHARE_MS), [loadStreak]);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) setRealtimeUserId(session?.user?.id || null);
    });
    return () => {
      active = false;
    };
  }, []);

  useRealtimeTables({
    subscriptions: realtimeUserId
      ? [
          { table: "users_streaks", filter: `user_id=eq.${realtimeUserId}` },
          { table: "streak_days", filter: `user_id=eq.${realtimeUserId}` },
        ]
      : [],
    enabled: Boolean(realtimeUserId),
    onChange: fetchStreakData,
    onReconnect: fetchStreakData,
    onRecover: fetchStreakData,
  });

  useEffect(() => {
    loadStreak(MOUNT_SHARE_MS);

    const handleUpdateEvent = () => {
      fetchStreakData();
    };

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchStreakData();
      }
    };

    window.addEventListener("hyper-tutor-streak-updated", handleUpdateEvent);
    window.addEventListener("focus", handleFocusOrVisibility);
    document.addEventListener("visibilitychange", handleFocusOrVisibility);

    return () => {
      window.removeEventListener("hyper-tutor-streak-updated", handleUpdateEvent);
      window.removeEventListener("focus", handleFocusOrVisibility);
      document.removeEventListener("visibilitychange", handleFocusOrVisibility);
    };
  }, [fetchStreakData, loadStreak]);

  return {
    currentStreak,
    longestStreak,
    freezeTokens,
    lastCompletedDate,
    lastActiveDate,
    weekDays,
    todayCompleted,
    loading,
    error,
    refreshStreak: fetchStreakData,
  };
}

export default useStreak;
