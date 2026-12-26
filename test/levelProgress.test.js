import test from "node:test";
import assert from "node:assert";
import {
  calculateXpLevel,
  LEVEL_MILESTONES,
  getNextLevelMilestone,
} from "../src/features/gamification/utils/levelCurve.js";
import { layoutRoad, roadPath } from "../src/features/gamification/utils/roadLayout.js";
import {
  getZoneForLevel,
  getXpRequiredForLevel,
  getZoneLevels,
} from "../src/features/gamification/utils/levelMilestones.js";

test("calculateXpLevel: zero and initial XP starts at Level 1", () => {
  const lvl0 = calculateXpLevel(0);
  assert.strictEqual(lvl0.level, 1);
  assert.strictEqual(lvl0.xpInCurrentLevel, 0);
  assert.strictEqual(lvl0.xpForNextLevel, 100);
  assert.strictEqual(lvl0.xpToNextLevel, 100);
  assert.strictEqual(lvl0.xpProgressPercent, 0);

  const lvl50 = calculateXpLevel(50);
  assert.strictEqual(lvl50.level, 1);
  assert.strictEqual(lvl50.xpInCurrentLevel, 50);
  assert.strictEqual(lvl50.xpToNextLevel, 50);
  assert.strictEqual(lvl50.xpProgressPercent, 50);
});

test("calculateXpLevel: levels up at exact threshold", () => {
  const lvl100 = calculateXpLevel(100);
  assert.strictEqual(lvl100.level, 2);
  assert.strictEqual(lvl100.xpInCurrentLevel, 0);
  assert.strictEqual(lvl100.xpForNextLevel, 150);
  assert.strictEqual(lvl100.xpToNextLevel, 150);
  assert.strictEqual(lvl100.xpProgressPercent, 0);
});

test("calculateXpLevel: handles high XP values correctly", () => {
  const lvl1000 = calculateXpLevel(1000);
  assert.ok(lvl1000.level > 2);
  assert.ok(lvl1000.xpProgressPercent >= 0 && lvl1000.xpProgressPercent <= 100);
});

test("calculateXpLevel: safely handles invalid or negative inputs", () => {
  const invalidNull = calculateXpLevel(null);
  assert.strictEqual(invalidNull.level, 1);

  const invalidNeg = calculateXpLevel(-500);
  assert.strictEqual(invalidNeg.level, 1);

  const invalidNaN = calculateXpLevel(NaN);
  assert.strictEqual(invalidNaN.level, 1);
});

test("getNextLevelMilestone: returns correct milestone for levels", () => {
  const m1 = getNextLevelMilestone(1);
  assert.strictEqual(m1.level, 3);

  const m3 = getNextLevelMilestone(3);
  assert.strictEqual(m3.level, 5);

  const mMax = getNextLevelMilestone(25);
  assert.strictEqual(mMax.level, 20); // Returns highest milestone
});

test("LEVEL_MILESTONES: contains expected non-empty array of milestone definitions", () => {
  assert.ok(Array.isArray(LEVEL_MILESTONES));
  assert.ok(LEVEL_MILESTONES.length >= 5);
  LEVEL_MILESTONES.forEach((m) => {
    assert.ok(typeof m.level === "number");
    assert.ok(typeof m.title === "string" && m.title.length > 0);
    assert.ok(typeof m.perk === "string" && m.perk.length > 0);
    assert.ok(typeof m.desc === "string" && m.desc.length > 0);
    assert.ok(typeof m.icon === "string" && m.icon.length > 0);
  });
});

test("calculateXpLevel: L4 requires 250 XP (50 x (level + 1)) per level curve formula", () => {
  // L1: 0 - 99 (100) -> L2: 100 - 249 (150) -> L3: 250 - 449 (200) -> L4: 450 - 699 (250)
  const lvl4Start = calculateXpLevel(450);
  assert.strictEqual(lvl4Start.level, 4);
  assert.strictEqual(lvl4Start.xpInCurrentLevel, 0);
  assert.strictEqual(lvl4Start.xpForNextLevel, 250); // 50 * (4 + 1)
  assert.strictEqual(lvl4Start.xpToNextLevel, 250);

  const lvl4Mid = calculateXpLevel(550);
  assert.strictEqual(lvl4Mid.level, 4);
  assert.strictEqual(lvl4Mid.xpInCurrentLevel, 100);
  assert.strictEqual(lvl4Mid.xpForNextLevel, 250);
  assert.strictEqual(lvl4Mid.xpToNextLevel, 150);
});

test("brand-new user (level 1, 0 XP) returns expected level state", () => {
  const brandNewUser = calculateXpLevel(0);
  assert.strictEqual(brandNewUser.level, 1);
  assert.strictEqual(brandNewUser.xpPoints, 0);
  assert.strictEqual(brandNewUser.xpInCurrentLevel, 0);
  assert.strictEqual(brandNewUser.xpForNextLevel, 100);
  assert.strictEqual(brandNewUser.xpToNextLevel, 100);
  assert.strictEqual(brandNewUser.xpProgressPercent, 0);
});

test("getZoneLevels: lists every level of a zone with its milestone and XP", () => {
  const levels = getZoneLevels(getZoneForLevel(5), 1);
  assert.deepStrictEqual(levels.map(({ level }) => level), [5, 6, 7, 8, 9]);
  assert.strictEqual(levels[0].title, "Knowledge Builder");
  assert.strictEqual(levels[0].xpRequired, 700);
  assert.strictEqual(levels[1].title, null);
});

test("getZoneLevels: the last zone moves along with the student", () => {
  const last = getZoneForLevel(20);
  const shown = (userLevel) => getZoneLevels(last, userLevel).map(({ level }) => level);
  assert.deepStrictEqual(shown(3), [20, 21, 22, 23, 24]);
  assert.deepStrictEqual(shown(24), [20, 21, 22, 23, 24]);
  assert.deepStrictEqual(shown(26), [25, 26, 27, 28, 29]);
});

test("milestones start at the XP the level curve gives them", () => {
  for (const { level, xpRequired } of LEVEL_MILESTONES) assert.strictEqual(getXpRequiredForLevel(level), xpRequired);
});

test("layoutRoad: rows wind back and forth and stay inside the map", () => {
  const { points, height } = layoutRoad(7, 300);
  assert.strictEqual(points.length, 7);
  assert.ok(points[0].x < points[1].x && points[1].x < points[2].x);
  assert.strictEqual(points[3].x, points[2].x); // the road turns down at the edge
  assert.ok(points[4].x < points[3].x);
  assert.ok(points.every(({ x, y }) => x > 0 && x < 300 && y > 0 && y < height));
});

test("roadPath: joins every stop, and one stop needs no road", () => {
  const { points, cell } = layoutRoad(7, 300);
  assert.strictEqual(roadPath(points, cell).match(/C/g).length, 6);
  assert.strictEqual(roadPath(points.slice(0, 1), cell), "");
});

test("getZoneForLevel: maps levels to correct zone names", () => {
  assert.strictEqual(getZoneForLevel(1).name, "Starter Valley");
  assert.strictEqual(getZoneForLevel(3).name, "Focus Grove");
  assert.strictEqual(getZoneForLevel(7).name, "Knowledge Citadel");
  assert.strictEqual(getZoneForLevel(15).name, "Scholar's Realm");
  assert.strictEqual(getZoneForLevel(25).name, "Legend Peak");
});

test("getXpRequiredForLevel: calculates cumulative XP for start of level", () => {
  assert.strictEqual(getXpRequiredForLevel(1), 0);
  assert.strictEqual(getXpRequiredForLevel(2), 100);
  assert.strictEqual(getXpRequiredForLevel(3), 250);
});
