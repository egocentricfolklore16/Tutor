import { LEVEL_MILESTONES, getNextLevelMilestone, calculateXpLevel } from "./levelCurve.js";

export { LEVEL_MILESTONES, getNextLevelMilestone, calculateXpLevel };

export const MAP_ZONES = [
  {
    id: "zone-1",
    name: "Starter Valley",
    startLevel: 1,
    endLevel: 2,
    icon: "sprout",
    description: "Begin your learning adventure and build daily habits",
  },
  {
    id: "zone-2",
    name: "Focus Grove",
    startLevel: 3,
    endLevel: 4,
    icon: "target",
    description: "Turn your first sessions into a steady study habit",
  },
  {
    id: "zone-3",
    name: "Knowledge Citadel",
    startLevel: 5,
    endLevel: 9,
    icon: "book",
    description: "Deepen what you know with regular quizzes and reviews",
  },
  {
    id: "zone-4",
    name: "Scholar's Realm",
    startLevel: 10,
    endLevel: 19,
    icon: "award",
    description: "Stand among the most dedicated learners",
  },
  {
    id: "zone-5",
    name: "Legend Peak",
    startLevel: 20,
    endLevel: Infinity,
    icon: "crown",
    description: "The top of the roadmap, reached by lasting dedication",
  },
];

/**
 * Find the zone configuration for a specific level number.
 */
export function getZoneForLevel(levelNumber) {
  const safeLvl = Math.max(1, Number(levelNumber) || 1);
  return (
    MAP_ZONES.find((z) => safeLvl >= z.startLevel && safeLvl <= z.endLevel) ||
    MAP_ZONES[MAP_ZONES.length - 1]
  );
}

/**
 * Calculates cumulative total XP required to reach the start of a level.
 */
export function getXpRequiredForLevel(targetLevel) {
  const safeTarget = Math.max(1, Number(targetLevel) || 1);
  let totalXp = 0;
  let xpForNext = 100;

  for (let lvl = 1; lvl < safeTarget; lvl++) {
    totalXp += xpForNext;
    xpForNext += 50;
  }
  return totalXp;
}

/** The last zone has no end, so it is shown five levels at a time. */
const LAST_ZONE_LEVELS = 5;

/** The levels of a zone, in order, each with its milestone if it has one. */
export function getZoneLevels(zone, userLevel = 1) {
  let first = zone.startLevel;
  let last = zone.endLevel;
  if (last === Infinity) {
    const passed = Math.max(0, (Number(userLevel) || 1) - first);
    first += Math.floor(passed / LAST_ZONE_LEVELS) * LAST_ZONE_LEVELS;
    last = first + LAST_ZONE_LEVELS - 1;
  }
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const level = first + index;
    const milestone = LEVEL_MILESTONES.find((item) => item.level === level);
    return { level, title: milestone?.title || null, desc: milestone?.desc || null, icon: milestone?.icon || null, xpRequired: getXpRequiredForLevel(level) };
  });
}
