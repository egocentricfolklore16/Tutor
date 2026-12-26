import React, { useState, useEffect, useCallback } from "react";
import { ArrowRight, Award } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getSignedInUser } from "../../lib/supabase";
import { gamificationService, BadgeGrid } from "../../features/gamification";
import { useRealtimeTables } from "../../lib/realtime";
import Card from "../common/Card";

function AchievementsCard() {
  const navigate = useNavigate();
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [userId, setUserId] = useState(null);

  const fetchAchievements = useCallback(async () => {
    setErrorMsg(null);
    try {
      const {
        data: { user },
      } = await getSignedInUser();

      if (!user) {
        setAchievements([]);
        return;
      }

      const badges = await gamificationService.getBadges(user.id);
      setAchievements(badges || []);
    } catch (err) {
      console.error("Error fetching achievements in AchievementsCard:", err);
      setErrorMsg("Failed to load achievements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAchievements();
  }, [fetchAchievements]);

  useEffect(() => {
    let active = true;
    getSignedInUser().then(({ data: { user } }) => {
      if (active) setUserId(user?.id || null);
    });
    return () => {
      active = false;
    };
  }, []);

  useRealtimeTables({
    subscriptions: userId
      ? [
          { table: "user_achievements", filter: `user_id=eq.${userId}` },
          { table: "quest_claims", filter: `user_id=eq.${userId}` },
          { table: "xp_events", filter: `user_id=eq.${userId}` },
        ]
      : [],
    enabled: Boolean(userId),
    onChange: fetchAchievements,
    onReconnect: fetchAchievements,
    onRecover: fetchAchievements,
  });

  const earnedCount = achievements.filter((a) => a.earned).length;
  const headingText = earnedCount ? `${earnedCount} of ${achievements.length} earned` : "Finish sessions, quizzes and reviews to earn your first.";

  return (
    <Card as="section" aria-labelledby="achievements-title" className="flex flex-col text-slate-700 dark:text-slate-200">
      <h2 id="achievements-title" className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
        <Award className="h-5 w-5 text-amber-600 dark:text-amber-300" aria-hidden="true" /> Achievements
      </h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{headingText}</p>

      <div className="mt-4">
        <BadgeGrid
          badges={achievements}
          loading={loading}
          error={errorMsg}
          compact={true}
          limit={6}
          onBadgeClick={() => navigate("/achievements")}
          onRetry={fetchAchievements}
        />
      </div>

      <button
        type="button"
        onClick={() => navigate("/achievements")}
        className="mt-auto inline-flex min-h-11 items-center gap-2 self-start rounded-xl pt-3 text-sm font-semibold text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-300"
      >
        View achievements <ArrowRight className="h-4 w-4" />
      </button>
    </Card>
  );
}

export default AchievementsCard;
