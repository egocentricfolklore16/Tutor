import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Lock, MapPin, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import Card from "../../../components/common/Card";
import Modal from "../../../components/common/ResponsiveSheet";
import { useProfile } from "../../../app/ProfileContext";
import { useLevelProgress } from "../hooks/useLevelProgress.js";
import { LEVEL_MILESTONES } from "../utils/levelCurve.js";
import { MAP_ZONES, getZoneForLevel, getZoneLevels } from "../utils/levelMilestones.js";
import { RoadmapRoad } from "./RoadmapRoad.jsx";

/** The most XP the server gives for one finished session. */
const SESSION_XP = 50;

const sessionsFor = (xp) => {
  const count = Math.ceil(xp / SESSION_XP);
  return `about ${count.toLocaleString()} study ${count === 1 ? "session" : "sessions"}`;
};

/** What a level means for this student, in a sentence. */
function describeLevel(item, { level, totalXp, xpInLevel, xpForLevel }) {
  if (item.level < level) return `You reached this level at ${item.xpRequired.toLocaleString()} XP.`;
  if (item.level === level) return `You are here, with ${xpInLevel.toLocaleString()} of the ${xpForLevel.toLocaleString()} XP you need for Level ${level + 1}.`;
  const left = item.xpRequired - totalXp;
  return `${left.toLocaleString()} XP to go. That is ${sessionsFor(left)}.`;
}

function describeLearners(learners) {
  if (!learners.length) return "";
  const [first, ...others] = learners;
  if (!others.length) return `${first.name} is at this level.`;
  return `${first.name} and ${others.length} ${others.length === 1 ? "other" : "others"} are at this level.`;
}

/** The student's level, what the next one takes, and a map of every zone. */
export function LevelRoadmap() {
  const { profile, isLoading: isProfileLoading } = useProfile();
  const hasProfile = Boolean(profile);
  const { level, totalXp, xpInLevel, xpForLevel, xpToNextLevel, learnersByLevel, weeklyXp, daysToNextLevel } = useLevelProgress();
  // Null follows the student, so the map moves on by itself after a level-up.
  const [openZoneId, setOpenZoneId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [newLevel, setNewLevel] = useState(null);
  const previousLevel = useRef(null);
  const zoneTabs = useRef(null);

  useEffect(() => {
    // Until the profile loads, the level is a placeholder and must not count as a level-up.
    if (!hasProfile) return;
    if (previousLevel.current && level > previousLevel.current) {
      setNewLevel(level);
      setOpenZoneId(null);
      setSelected(null);
    }
    previousLevel.current = level;
  }, [level, hasProfile]);

  const currentZone = getZoneForLevel(level);
  const zone = MAP_ZONES.find(({ id }) => id === openZoneId) || currentZone;
  const nextZone = MAP_ZONES[MAP_ZONES.indexOf(zone) + 1] || null;
  const levels = useMemo(() => getZoneLevels(zone, level), [zone, level]);
  const item = levels.find((entry) => entry.level === selected) || levels.find((entry) => entry.level === level) || levels[0];
  const percent = xpForLevel > 0 ? Math.min(100, Math.max(0, (xpInLevel / xpForLevel) * 100)) : 0;
  const learners = describeLearners(learnersByLevel.get(item.level) || []);
  const reachedTitle = LEVEL_MILESTONES.find((milestone) => milestone.level === newLevel)?.title;

  // On phones the zones scroll sideways, so bring the open one into view.
  useEffect(() => {
    const row = zoneTabs.current;
    const open = row?.querySelector('[aria-pressed="true"]');
    if (open) row.scrollLeft = open.offsetLeft - row.offsetLeft - 16;
  }, [zone.id, isProfileLoading]);

  const openZone = (id) => {
    setOpenZoneId(id);
    setSelected(null);
  };

  if (isProfileLoading) return <div role="status" className="h-[620px] rounded-2xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-900"><span className="sr-only">Loading your roadmap</span></div>;

  return (
    <Card as="section" aria-labelledby="roadmap-title">
      <Modal isOpen={newLevel !== null} onClose={() => setNewLevel(null)} title="" maxWidth="max-w-sm">
        <div className="text-center">
          <img src="/owl/lumo-happy-small.webp" alt="" className="mx-auto h-24 w-24 object-contain" />
          <h2 className="mt-2 flex items-center justify-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
            <Sparkles className="h-5 w-5 text-amber-500" aria-hidden="true" /> You reached Level {newLevel}!
          </h2>
          {reachedTitle && <p className="mt-2 text-slate-700 dark:text-slate-200">You are now a {reachedTitle}.</p>}
          <button type="button" onClick={() => setNewLevel(null)} className="mt-6 min-h-11 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">Keep going</button>
        </div>
      </Modal>

      <h2 id="roadmap-title" className="font-semibold text-slate-900 dark:text-white">Your roadmap</h2>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <p className="text-slate-600 dark:text-slate-300"><span className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">Level {level}</span> in {currentZone.name}</p>
        <p className="text-sm text-slate-600 dark:text-slate-300">{totalXp.toLocaleString()} XP in total{weeklyXp > 0 && `, ${weeklyXp.toLocaleString()} in the last 7 days`}</p>
      </div>
      <div role="progressbar" aria-label={`Progress to Level ${level + 1}`} aria-valuemin={0} aria-valuemax={xpForLevel} aria-valuenow={xpInLevel} aria-valuetext={`${xpInLevel} of ${xpForLevel} XP`} className="mt-3 h-3 overflow-hidden rounded-full bg-amber-100 dark:bg-slate-800">
        <div className="h-full rounded-full bg-amber-500 transition-[width] duration-500 motion-reduce:transition-none dark:bg-[#fbbf24]" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
        {xpToNextLevel.toLocaleString()} XP to Level {level + 1}, {sessionsFor(xpToNextLevel)}.
        {daysToNextLevel > 0 && ` At this week's pace you will be there in ${daysToNextLevel} ${daysToNextLevel === 1 ? "day" : "days"}.`}
      </p>

      <div ref={zoneTabs} role="group" aria-label="Zones" className="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 py-1">
        {MAP_ZONES.map((entry) => {
          const isOpen = entry.id === zone.id;
          const isCurrent = entry.id === currentZone.id;
          const Icon = isCurrent ? MapPin : level > entry.endLevel ? Check : Lock;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={isOpen}
              onClick={() => openZone(entry.id)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${isOpen ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-700 hover:border-emerald-600 dark:border-slate-700 dark:text-slate-200"}`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="block whitespace-nowrap text-sm font-semibold">{entry.name}</span>
                <span className="block text-xs">{entry.endLevel === Infinity ? `Level ${entry.startLevel} and up` : `Levels ${entry.startLevel} to ${entry.endLevel}`}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mb-3 mt-3 text-sm text-slate-600 dark:text-slate-300">{zone.description}.</p>

      <RoadmapRoad
        key={zone.id}
        zone={zone}
        nextZone={nextZone}
        levels={levels}
        userLevel={level}
        progressPercent={percent}
        selectedLevel={item.level}
        learnersByLevel={learnersByLevel}
        onSelect={setSelected}
        onOpenZone={openZone}
      />

      <div aria-live="polite" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="font-semibold text-slate-900 dark:text-white">Level {item.level}{item.title && `: ${item.title}`}</h3>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{describeLevel(item, { level, totalXp, xpInLevel, xpForLevel })}</p>
          {learners && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{learners}</p>}
        </div>
        {item.level >= level && <Link to="/courses" className="inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">Earn XP</Link>}
      </div>
    </Card>
  );
}

export default LevelRoadmap;
