import { toDate } from "../../lib/dates.js";

// Local calendar day: toISOString() would shift late-night or early-morning sessions to another day.
const dateKey = (value) => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = toDate(value);
  if (!date) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

export function calculateWeeklyProgress(sessions = []) {
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  const start = new Date(today);
  start.setDate(today.getDate() - 6);
  start.setHours(0, 0, 0, 0);

  const chart = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      key: dateKey(date),
      day: date.toLocaleDateString("en-US", { weekday: "short" }),
      hours: 0,
    };
  });

  const chartByDate = new Map(chart.map((item) => [item.key, item]));
  sessions.forEach((session) => {
    const day = chartByDate.get(dateKey(session.Date));
    if (day) day.hours += Number.parseFloat(session.Duration) || 0;
  });

  return {
    chart,
    totalHours: chart.reduce((total, item) => total + item.hours, 0),
  };
}
