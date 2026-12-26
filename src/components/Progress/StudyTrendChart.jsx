import { useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Card from "../common/Card";
import useTheme from "../../hooks/useTheme";
import { formatStudyTime } from "../../lib/progressStats.js";
import { buildStudyBars, formatYAxisTicks } from "./studyTrendUtils";

const COLORS = {
  light: { bar: "#047857", hover: "#065f46", average: "#64748b", text: "#475569", grid: "#e2e8f0" },
  dark: { bar: "#3ecf9a", hover: "#6ee7b7", average: "#a7b8b2", text: "#a7b8b2", grid: "#2c3b37" },
};
const UNIT = { day: "Each bar is a day", week: "Each bar is 7 days", month: "Each bar is a month" };
const toggle = "min-h-11 rounded-xl px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-200 dark:hover:bg-slate-800";

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function ChartTooltip({ active, payload, goal, showAverage }) {
  const bar = active && payload?.[0]?.payload;
  if (!bar) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
      <p className="text-base font-bold text-slate-900 dark:text-white">{formatStudyTime(bar.hours)}</p>
      <p>{bar.title}</p>
      {showAverage && <p className="mt-1">7-day average: {formatStudyTime(bar.avg7)}</p>}
      {goal > 0 && <p className="mt-1">Goal: {formatStudyTime(goal)}</p>}
    </div>
  );
}

/** Time studied per day, week or month, depending on how long the period is. Planned time is never drawn. */
function StudyTrendChart({ sessions = [], days = 30, dailyGoalHours = 0, weeklyGoalHours = 0, title = "Time studied" }) {
  const colors = COLORS[useTheme()] || COLORS.light;
  const [averageOn, setAverageOn] = useState(true);
  const [showTable, setShowTable] = useState(false);

  const { bars, stats, unit } = useMemo(
    () => buildStudyBars(sessions.filter((session) => session.isCompleted), { days }),
    [sessions, days]
  );
  const goal = unit === "day" ? dailyGoalHours : unit === "week" ? weeklyGoalHours : 0;
  const hasAverage = unit === "day";
  const showAverage = hasAverage && averageOn;
  const { niceMax, ticks } = formatYAxisTicks(Math.max(goal, ...bars.map((bar) => bar.hours)));
  const isEmpty = stats.totalHours === 0;
  const footer = [
    ["Days studied", `${stats.activeDays} of ${stats.totalDays}`],
    ["Average study day", formatStudyTime(stats.activeDays ? stats.totalHours / stats.activeDays : 0)],
    ["Best day", stats.peakDate ? `${stats.peakDate}, ${formatStudyTime(stats.peakHours)}` : "–"],
  ];

  return (
    <Card as="section" aria-labelledby="study-trend-title">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div>
          <h3 id="study-trend-title" className="font-semibold text-slate-900 dark:text-white">{title}</h3>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{UNIT[unit]}</p>
        </div>
        {!isEmpty && (
          <div className="-mr-2 flex flex-wrap">
            {hasAverage && !showTable && (
              <button type="button" aria-pressed={averageOn} onClick={() => setAverageOn((on) => !on)} className={toggle}>
                {averageOn ? "Hide average" : "Show average"}
              </button>
            )}
            <button type="button" aria-pressed={showTable} onClick={() => setShowTable((on) => !on)} className={toggle}>
              {showTable ? "Show chart" : "Show table"}
            </button>
          </div>
        )}
      </div>

      {isEmpty && (
        <div className="mt-4 flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 p-6 text-center dark:border-slate-700">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">No finished sessions in this period</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Finish a study session and your time will show up here.</p>
        </div>
      )}

      {!isEmpty && !showTable && (
        <>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: colors.bar }} />Time studied</li>
            {showAverage && <li className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: colors.average }} />7-day average</li>}
            {goal > 0 && <li className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed" style={{ borderColor: colors.text }} />{`${unit === "day" ? "Daily" : "Weekly"} goal, ${formatStudyTime(goal)}`}</li>}
          </ul>
          <div className="mt-3 h-64 w-full touch-pan-y">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={bars} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} title={`${title}. Use the left and right arrow keys to read each bar.`}>
                <CartesianGrid vertical={false} stroke={colors.grid} />
                <XAxis dataKey="key" tickFormatter={(key) => bars.find((bar) => bar.key === key)?.label ?? key} tick={{ fill: colors.text, fontSize: 12 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} dy={6} />
                <YAxis width={42} domain={[0, niceMax]} ticks={ticks} tickFormatter={(hours) => (niceMax <= 2 ? `${hours * 60}m` : `${hours}h`)} tick={{ fill: colors.text, fontSize: 12 }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip goal={goal} showAverage={showAverage} />} cursor={{ fill: colors.grid, opacity: 0.6 }} />
                <Bar dataKey="hours" fill={colors.bar} activeBar={{ fill: colors.hover }} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={!prefersReducedMotion()} animationDuration={400} />
                {goal > 0 && <ReferenceLine y={goal} stroke={colors.text} strokeWidth={1.5} strokeDasharray="6 4" />}
                {showAverage && <Line type="monotone" dataKey="avg7" stroke={colors.average} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={!prefersReducedMotion()} animationDuration={400} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}

      {!isEmpty && showTable && (
        <div className="mt-3 max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label={`${title} table`}>
          <table className="w-full text-left text-sm text-slate-700 dark:text-slate-200">
            <thead className="sticky top-0 bg-white dark:bg-slate-900">
              <tr>
                <th scope="col" className="py-2 pr-3 font-semibold">{unit === "day" ? "Day" : unit === "week" ? "Week" : "Month"}</th>
                <th scope="col" className="py-2 text-right font-semibold">Time studied</th>
                {hasAverage && <th scope="col" className="py-2 pl-3 text-right font-semibold">7-day average</th>}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...bars].reverse().map((bar) => (
                <tr key={bar.key} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-2 pr-3">{bar.title}</td>
                  <td className="py-2 text-right">{formatStudyTime(bar.hours)}</td>
                  {hasAverage && <td className="py-2 pl-3 text-right">{formatStudyTime(bar.avg7)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        {footer.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-600 dark:text-slate-300">{label}</dt>
            <dd className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export default StudyTrendChart;
