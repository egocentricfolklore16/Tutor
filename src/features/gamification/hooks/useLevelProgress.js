import { useEffect, useMemo, useState } from "react";
import useGamification from "./useGamification.js";
import useLeaderboard from "../../../hooks/useLeaderboard.js";
import supabase, { getSignedInUser } from "../../../lib/supabase.js";
import { calculateXpLevel, sumWeeklyXp } from "../utils/levelCurve.js";

/** XP from the last 7 days. Sessions, quests and other rewards each keep their own record. */
async function loadWeeklyXp() {
  const { data: { user } } = await getSignedInUser();
  if (!user) return 0;
  const since = new Date();
  since.setDate(since.getDate() - 7);
  const isoDate = since.toISOString();
  const [sessions, quests, events] = await Promise.all([
    supabase.from("study_history").select("xp:xp_earned").eq("user_id", user.id).gte("completed_at", isoDate),
    supabase.from("quest_claims").select("xp:xp_awarded").eq("user_id", user.id).gte("claimed_at", isoDate),
    supabase.from("xp_events").select("xp:amount").eq("user_id", user.id).gte("created_at", isoDate),
  ]);
  const error = sessions.error || quests.error || events.error;
  if (error) throw error;
  return sumWeeklyXp(sessions.data, quests.data, events.data);
}

/** The student's level and pace, and which other learners are at each level, for the roadmap. */
export function useLevelProgress() {
  const { xp } = useGamification();
  const { entries } = useLeaderboard({ scope: "global", period: "all_time", metric: "xp", limit: 50 });
  const [weeklyXp, setWeeklyXp] = useState(0);

  // XP changes when something is earned, so the week is added up again then.
  useEffect(() => {
    let active = true;
    loadWeeklyXp()
      .then((total) => { if (active) setWeeklyXp(total); })
      .catch((error) => console.warn("Unable to load this week's XP:", error));
    return () => { active = false; };
  }, [xp.total]);

  const learnersByLevel = useMemo(() => {
    const map = new Map();
    for (const entry of entries || []) {
      if (entry.is_me) continue;
      const { level } = calculateXpLevel(entry.value);
      if (!map.has(level)) map.set(level, []);
      map.get(level).push({
        id: entry.user_id || entry.username,
        name: entry.full_name || entry.username || "A learner",
        userImg: entry.user_img,
      });
    }
    return map;
  }, [entries]);

  return {
    level: xp.level,
    totalXp: xp.total,
    xpInLevel: xp.xpInCurrentLevel,
    xpForLevel: xp.xpForNextLevel,
    xpToNextLevel: xp.xpToNextLevel,
    learnersByLevel,
    weeklyXp,
    daysToNextLevel: weeklyXp > 0 ? Math.ceil(xp.xpToNextLevel / (weeklyXp / 7)) : null,
  };
}

export default useLevelProgress;
