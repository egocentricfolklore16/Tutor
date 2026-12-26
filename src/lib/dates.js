export const toDate = (v) => {
  if (v instanceof Date) return isNaN(v) ? null : v;
  if (v == null || v === '') return null;
  const d = new Date(v);
  return isNaN(d) ? null : d;
};

export const toTime = (v) => toDate(v)?.getTime() ?? 0;

/**
 * The calendar day of a value as YYYY-MM-DD, in the student's own time zone. "" if it isn't a date.
 * A value with no time, such as Study.Date, already is a calendar day. Reading it as a Date would
 * make it midnight UTC, which is the day before in the Americas.
 */
export const localDateKey = (v) => {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = toDate(v);
  if (!d) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
