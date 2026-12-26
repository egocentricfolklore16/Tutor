/**
 * Pure function to calculate XP level, progress into level, and XP needed for next level.
 * Level 1: 0 - 99 XP
 * Level 2: 100 - 249 XP (+150)
 * Level 3: 250 - 449 XP (+200), etc.
 */
export function calculateXpLevel(xpPoints = 0) {
  const safeXp = Math.max(0, Number.isFinite(Number(xpPoints)) ? Number(xpPoints) : 0);
  let level = 1;
  let currentLevelBaseXp = 0;
  let xpForNextLevel = 100;

  while (safeXp >= currentLevelBaseXp + xpForNextLevel) {
    currentLevelBaseXp += xpForNextLevel;
    level += 1;
    xpForNextLevel += 50;
  }

  const xpInCurrentLevel = safeXp - currentLevelBaseXp;
  const xpToNextLevel = xpForNextLevel - xpInCurrentLevel;
  const xpProgressPercent = Math.min(100, Math.max(0, Math.floor((xpInCurrentLevel / xpForNextLevel) * 100)));

  return {
    level,
    xpPoints: safeXp,
    xpInCurrentLevel,
    xpForNextLevel,
    xpToNextLevel,
    xpProgressPercent,
  };
}

export const LEVEL_MILESTONES = [
  {
    level: 1,
    title: "Curious Learner",
    desc: "You've started your learning journey",
    perk: "You've started your learning journey",
    icon: "zap",
    xpRequired: 0,
  },
  {
    level: 3,
    title: "Focus Apprentice",
    desc: "You're building a real study habit",
    perk: "You're building a real study habit",
    icon: "shield",
    xpRequired: 250,
  },
  {
    level: 5,
    title: "Knowledge Builder",
    desc: "Your regular practice is paying off",
    perk: "Your regular practice is paying off",
    icon: "book",
    xpRequired: 700,
  },
  {
    level: 10,
    title: "Scholar Master",
    desc: "You're among the most dedicated learners",
    perk: "You're among the most dedicated learners",
    icon: "award",
    xpRequired: 2700,
  },
  {
    level: 20,
    title: "Hyper Tutor Legend",
    desc: "You've reached the top of the roadmap",
    perk: "You've reached the top of the roadmap",
    icon: "crown",
    xpRequired: 10450,
  },
];

export function getNextLevelMilestone(currentLevel) {
  const safeLevel = Math.max(1, Number.isFinite(Number(currentLevel)) ? Number(currentLevel) : 1);
  return LEVEL_MILESTONES.find((m) => m.level > safeLevel) || LEVEL_MILESTONES[LEVEL_MILESTONES.length - 1];
}

/** Adds up lists of `{ xp }` rows. */
export const sumWeeklyXp = (...lists) =>
  lists.flatMap((rows) => rows || []).reduce((sum, row) => sum + (Number(row.xp) || 0), 0);
