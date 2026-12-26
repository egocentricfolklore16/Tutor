import { useEffect, useRef, useState } from "react";
import { Award, BookOpen, Check, Crown, Flag, Lock, Shield, Sprout, Target, Zap } from "lucide-react";
import Avatar from "../../../components/common/Avatar";
import { layoutRoad, roadPath } from "../utils/roadLayout.js";

const ICONS = { zap: Zap, shield: Shield, book: BookOpen, award: Award, crown: Crown, sprout: Sprout, target: Target };
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900";

function stopClass(state) {
  if (state === "done") return "border-emerald-700 bg-emerald-700 text-white";
  if (state === "current") return "border-amber-500 bg-amber-300 text-amber-950 ring-4 ring-amber-400/30";
  return "border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300";
}

/** One zone of the level map: a winding road with a stop for each level, ending at the next zone. */
export function RoadmapRoad({ zone, nextZone, levels, userLevel, progressPercent, selectedLevel, learnersByLevel, onSelect, onOpenZone }) {
  const frame = useRef(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const stops = levels.length + (nextZone ? 1 : 0);
  const { points, cell, height } = layoutRoad(stops, width || 320);
  const road = roadPath(points, cell);
  const here = levels.findIndex(({ level }) => level === userLevel);
  const passed = userLevel > levels[levels.length - 1].level;
  const travelled = passed ? road : here > 0 ? roadPath(points.slice(0, here + 1), cell) : "";
  const stretch = here >= 0 ? roadPath(points.slice(here, here + 2), cell) : "";
  const ZoneIcon = ICONS[zone.icon] || Flag;
  const place = (index) => ({ left: points[index].x, top: points[index].y, width: Math.min(cell, 132) });
  const stop = `absolute flex -translate-x-1/2 -translate-y-7 flex-col items-center rounded-2xl px-1 text-center ${focus}`;

  return (
    <div ref={frame} className="relative overflow-hidden rounded-2xl bg-emerald-50/60 dark:bg-ht-base" style={{ height }}>
      <ZoneIcon className="pointer-events-none absolute -bottom-6 -right-6 h-40 w-40 text-emerald-700/5 dark:text-emerald-300/5" aria-hidden="true" />
      {width > 0 && (
        <>
          <svg aria-hidden="true" width={width} height={height} className="absolute inset-0" fill="none" strokeLinecap="round">
            <path d={road} strokeWidth="18" className="stroke-slate-200 dark:stroke-ht-border" />
            {travelled && <path d={travelled} strokeWidth="18" className="stroke-emerald-600 dark:stroke-emerald-700" />}
            {stretch && progressPercent > 0 && <path d={stretch} strokeWidth="18" pathLength="100" strokeDasharray={`${progressPercent} 200`} className="stroke-amber-400" />}
            <path d={road} strokeWidth="2" strokeDasharray="6 10" className="stroke-white/80 dark:stroke-ht-text-faint/60" />
          </svg>
          <ol aria-label={`Levels in ${zone.name}`}>
            {levels.map((item, index) => {
              const state = item.level < userLevel ? "done" : item.level === userLevel ? "current" : "ahead";
              const Icon = ICONS[item.icon];
              const learners = learnersByLevel.get(item.level) || [];
              const selected = item.level === selectedLevel;
              return (
                <li key={item.level}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-current={state === "current" ? "step" : undefined}
                    aria-label={`Level ${item.level}${item.title ? `, ${item.title}` : ""}, ${state === "done" ? "reached" : state === "current" ? "you are here" : `starts at ${item.xpRequired.toLocaleString()} XP`}`}
                    onClick={() => onSelect(item.level)}
                    style={place(index)}
                    className={stop}
                  >
                    {state === "current" && <img src="/owl/lumo-happy-small.webp" alt="" className="pointer-events-none absolute -top-9 z-10 h-11 w-11 object-contain" />}
                    <span className={`relative flex h-14 w-14 items-center justify-center rounded-full border-2 text-lg font-extrabold shadow-sm transition-transform hover:scale-105 motion-reduce:transform-none ${stopClass(state)} ${selected ? "outline-2 outline-offset-4 outline-emerald-600 dark:outline-emerald-300" : ""}`}>
                      {state === "done" ? <Check className="h-6 w-6" strokeWidth={3} aria-hidden="true" /> : state === "ahead" && Icon ? <Icon className="h-6 w-6" aria-hidden="true" /> : item.level}
                      {learners.length > 0 && (
                        <span className="absolute -right-4 -top-1 flex -space-x-2">
                          {learners.slice(0, 2).map((learner) => <Avatar key={learner.id} src={learner.userImg} name={learner.name} size="xs" className="border-2 border-white dark:border-slate-800" />)}
                        </span>
                      )}
                    </span>
                    <span className="mt-1.5 text-xs font-bold leading-4 text-slate-900 dark:text-white">{item.title || `Level ${item.level}`}</span>
                    <span className="text-xs leading-4 text-slate-600 dark:text-slate-300">{state === "current" ? "You are here" : `${item.xpRequired.toLocaleString()} XP`}</span>
                  </button>
                </li>
              );
            })}
            {nextZone && (
              <li>
                <button type="button" onClick={() => onOpenZone(nextZone.id)} style={place(levels.length)} className={stop}>
                  <span className={`flex h-14 w-14 items-center justify-center rounded-2xl border-2 shadow-sm transition-transform hover:scale-105 motion-reduce:transform-none ${passed ? stopClass("done") : "border-dashed border-slate-400 bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                    {passed ? <Flag className="h-6 w-6" aria-hidden="true" /> : <Lock className="h-5 w-5" aria-hidden="true" />}
                  </span>
                  <span className="mt-1.5 text-xs font-bold leading-4 text-slate-900 dark:text-white">{nextZone.name}</span>
                  <span className="text-xs leading-4 text-slate-600 dark:text-slate-300">Next zone</span>
                </button>
              </li>
            )}
          </ol>
        </>
      )}
    </div>
  );
}
