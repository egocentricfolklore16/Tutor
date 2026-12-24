import supabase from "./supabase.js";

/**
 * Calculates XP level info given total XP points.
 * Level 1: 0 - 99 XP
 * Level 2: 100 - 249 XP (+150)
 * Level 3: 250 - 449 XP (+200), etc.
 */
export function calculateXpLevel(xpPoints = 0) {
  let level = 1;
  let currentLevelBaseXp = 0;
  let xpForNextLevel = 100;

  while (xpPoints >= currentLevelBaseXp + xpForNextLevel) {
    currentLevelBaseXp += xpForNextLevel;
    level += 1;
    xpForNextLevel += 50;
  }

  const xpInCurrentLevel = xpPoints - currentLevelBaseXp;
  const xpToNextLevel = xpForNextLevel - xpInCurrentLevel;
  const xpProgressPercent = Math.min(100, Math.max(0, Math.floor((xpInCurrentLevel / xpForNextLevel) * 100)));

  return {
    level,
    xpPoints,
    xpInCurrentLevel,
    xpForNextLevel,
    xpToNextLevel,
    xpProgressPercent,
  };
}

/**
 * Request a server-authorized reward. Client-side profile writes are not a safe fallback.
 */
export async function awardUserRewards(userId, { xp = 0, gems = 0 } = {}) {
  if (!userId) return { data: null, error: new Error("Missing user id") };

  try {
    const { data, error } = await supabase.rpc("award_user_rewards", {
      activity_user_id: userId,
      xp_amount: xp,
      gems_amount: gems,
    });
    return { data, error };
  } catch (err) {
    console.error("Unexpected reward RPC failure:", err);
    return { data: null, error: err };
  }
}
