import Card from "../common/Card";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAITutor } from "../../app/AITutorContext";
import { useSkillMap } from "../../hooks/useSkillMap";

const STATUS = {
  practice: { label: "Needs practice", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  growing: { label: "Getting there", className: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200" },
  new: { label: "Not enough answers yet", className: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" },
  strong: { label: "Strong", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
};
const FIRST_SHOWN = 6;
const FILTERS = [["all", "All"], ...Object.entries(STATUS).map(([id, { label }]) => [id, id === "new" ? "Too few answers" : label])];
const button = "min-h-11 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";

function describe(skill) {
  const parts = skill.subject ? [skill.subject] : [];
  if (skill.checks) parts.push(`${skill.correct} of ${skill.checks} answers right`);
  if (skill.gaps.some((gap) => gap.id)) parts.push("your tutor noticed this");
  if (skill.own) parts.push("you added this");
  const line = parts.join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function SkillMap() {
  const { skills, failed, reload, clearGaps } = useSkillMap();
  const { askInPanel } = useAITutor();
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState("all");
  const [savingKey, setSavingKey] = useState(null);
  const [error, setError] = useState("");

  const clear = async (skill) => {
    setSavingKey(skill.key);
    setError("");
    try {
      await clearGaps(skill);
    } catch (saveError) {
      console.error("Unable to clear the weak spot:", saveError);
      setError("That wasn't saved. Check your connection and try again.");
    } finally {
      setSavingKey(null);
    }
  };

  const countOf = (id) => (id === "all" ? skills.length : skills.filter((skill) => skill.status === id).length);
  const filters = skills ? FILTERS.map(([id, label]) => ({ id, label, count: countOf(id) })).filter(({ count }) => count > 0) : [];
  // Clearing the last weak spot empties its group, so fall back to every topic.
  const active = filters.some(({ id }) => id === filter) ? filter : "all";
  const matching = active === "all" ? skills : skills.filter((skill) => skill.status === active);
  const shown = showAll ? matching : matching?.slice(0, FIRST_SHOWN);

  return (
    <Card as="section" aria-labelledby="skill-map-title">
      <h2 id="skill-map-title" className="font-semibold text-slate-900 dark:text-white">What you know</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Based on your quiz answers, card reviews and tutor chats.</p>

      {failed && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          We couldn&apos;t load your topics.
          <button type="button" onClick={reload} className={`${button} text-emerald-700 dark:text-emerald-300`}>Try again</button>
        </div>
      )}
      {!failed && !skills && <div role="status" className="mt-4 h-24 rounded-xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800"><span className="sr-only">Loading your topics</span></div>}
      {!failed && skills?.length === 0 && (
        <p className="mt-4 text-sm text-slate-700 dark:text-slate-200">
          Take a quiz in one of your <Link to="/courses" className="font-semibold text-emerald-700 underline dark:text-emerald-300">courses</Link> and your topics will appear here.
        </p>
      )}
      {error && <p role="alert" className="mt-4 text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>}

      {!failed && filters.length > 2 && (
        <div role="group" aria-label="Show topics" className="mt-4 flex flex-wrap gap-2">
          {filters.map(({ id, label, count }) => (
            <button
              key={id}
              type="button"
              aria-pressed={active === id}
              onClick={() => { setFilter(id); setShowAll(false); }}
              className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${active === id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 text-slate-700 hover:border-emerald-600 dark:border-slate-700 dark:text-slate-200"}`}
            >
              {label} {count}
            </button>
          ))}
        </div>
      )}

      {!failed && shown?.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {shown.map((skill) => (
            <li key={skill.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-52">
                <p className="break-words font-semibold text-slate-900 dark:text-white">{skill.topic}</p>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{describe(skill)}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS[skill.status].className}`}>{STATUS[skill.status].label}</span>
              {skill.status !== "strong" && (
                <div className="flex gap-2">
                  <button type="button" aria-label={`Practise ${skill.topic}`} onClick={() => askInPanel(`Help me practise ${skill.topic}. Ask me one question at a time and check my answer.`)} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`}>Practise</button>
                  {skill.gaps.length > 0 && (
                    <button type="button" aria-label={`I know ${skill.topic} now`} disabled={savingKey !== null} onClick={() => clear(skill)} className={`${button} text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:text-slate-200 dark:hover:bg-slate-800`}>I know this now</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!failed && matching?.length > FIRST_SHOWN && (
        <button type="button" aria-expanded={showAll} onClick={() => setShowAll((open) => !open)} className={`${button} mt-2 text-emerald-700 dark:text-emerald-300`}>{showAll ? "Show fewer" : `Show all ${matching.length} topics`}</button>
      )}
    </Card>
  );
}

export default SkillMap;
