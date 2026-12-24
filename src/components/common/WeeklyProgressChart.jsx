import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import useTheme from "../../hooks/useTheme";

export default function WeeklyProgressChart({ chart, totalHours }) {
  const isDark = useTheme() === "dark";
  const chartColors = isDark
    ? {
        grid: "var(--color-ht-border)",
        axis: "var(--color-ht-text-faint)",
        series: "var(--color-ht-chart-emerald)",
        fill: "var(--color-ht-chart-fill)",
      }
    : { grid: "#f0f0f0", axis: "#6b7280", series: "#ef4444", fill: "#fee2e2" };

  return (
    <div className="rounded-lg border border-gray-200/60 bg-white p-5 dark:border-slate-700/50 dark:bg-slate-900">
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-slate-100">Weekly Progress</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">Planned study time over the last 7 days</p>
        </div>
        <span className="shrink-0 text-sm font-semibold text-gray-600 dark:text-slate-300">
          {totalHours.toFixed(1)} hrs
        </span>
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chart} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
            <XAxis dataKey="day" stroke={chartColors.axis} fontSize={12} />
            <YAxis stroke={chartColors.axis} fontSize={12} allowDecimals={false} />
            <Tooltip
              formatter={(value) => [`${value} hrs`, "Study time"]}
              contentStyle={isDark
                ? {
                    backgroundColor: "var(--color-ht-raised)",
                    borderColor: "var(--color-ht-border-strong)",
                    borderRadius: "8px",
                    color: "var(--color-ht-text)",
                    boxShadow: "none",
                  }
                : undefined}
            />
            <Area
              type="monotone"
              dataKey="hours"
              stroke={chartColors.series}
              strokeWidth={2}
              fill={chartColors.fill}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
