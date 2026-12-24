import { toDate } from "../../lib/dates";

const dateKey = (value) => {
  const date = toDate(value);
  return date ? date.toISOString().slice(0, 10) : "";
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
