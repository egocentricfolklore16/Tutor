import { useCallback, useEffect, useState } from "react";
import { hasNewLevel } from "../utils/levelCelebration.js";

const LEVEL_SEEN_KEY = "hyper_tutor_last_seen_level";

export function useCelebrations(currentLevel, userId) {
  const [activeCelebration, setActiveCelebration] = useState(null);

  useEffect(() => {
    // Without a loaded user the level is only a placeholder.
    if (!userId || typeof currentLevel !== "number") return;

    const key = `${LEVEL_SEEN_KEY}:${userId}`;
    try {
      if (hasNewLevel(localStorage.getItem(key), currentLevel)) {
        setActiveCelebration({
          type: "level-up",
          level: currentLevel,
          title: `Level Up! Level ${currentLevel}`,
          message: "You've reached a new study tier!",
        });
      }
      localStorage.setItem(key, String(currentLevel));
    } catch (error) {
      console.warn("Unable to track the last seen level:", error);
    }
  }, [currentLevel, userId]);

  const triggerCelebration = useCallback((celebration) => {
    setActiveCelebration(celebration);
  }, []);

  const dismissCelebration = useCallback(() => {
    setActiveCelebration(null);
  }, []);

  return {
    activeCelebration,
    triggerCelebration,
    dismissCelebration,
  };
}

export default useCelebrations;
