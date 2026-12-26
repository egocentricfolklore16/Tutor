import React, { useState, useEffect, useCallback } from "react";
import { ArrowRight, Award, Star } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getSignedInUser } from "../../lib/supabase";
import { gamificationService, BadgeGrid } from "../../features/gamification";
import { useRealtimeTables } from "../../lib/realtime";

function AchievementsCard() {
  const navigate = useNavigate();
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [userId, setUserId] = useState(null);

  const fetchAchievements = useCallback(async () => {
    setLoading(true);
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

  const hasEarned = achievements.some((a) => a.earned);
  const headingText = hasEarned ? "Your wins are adding up" : "Start earning achievements";

  return (
    <section className="accent-card-achievements rounded-lg border border-current/10 p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5" />
          <p className="text-xs font-bold uppercase tracking-[0.18em]">Achievements</p>
        </div>
        <Star className="h-5 w-5 fill-current" />
      </div>

      <h2 className="mt-3 text-xl font-bold text-gray-900">{headingText}</h2>

      <div className="mt-4">
        <BadgeGrid
          badges={achievements}
          loading={loading}
          error={errorMsg}
          compact={true}
          limit={3}
          onBadgeClick={() => navigate("/achievements")}
          onRetry={fetchAchievements}
        />
      </div>

      <button
        type="button"
        onClick={() => navigate("/achievements")}
        className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current rounded-md"
      >
        View achievements <ArrowRight className="h-4 w-4" />
      </button>
    </section>
  );
}

export default AchievementsCard;
