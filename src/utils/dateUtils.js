/**
 * Date helpers shared by the data layer.
 *
 * Why this exists: `new Date('2026-03-31')` is midnight UTC, i.e. the evening of
 * 2026-03-30 in Brazil. Treating a date-only string ("AAAA-MM-DD") as UTC made the
 * last day of an import window (and of a comparison period) fall outside the range.
 * Date-only strings are always parsed here as LOCAL calendar days.
 */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses a Date, ISO string or "AAAA-MM-DD" (as a local day). Returns an Invalid Date if unparsable. */
export const parseLocalDate = (value) => {
  if (value instanceof Date) return new Date(value.getTime());
  const match = typeof value === 'string' ? DATE_ONLY.exec(value.trim()) : null;
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0);
  return new Date(value);
};

export const startOfLocalDay = (value) => {
  const d = parseLocalDate(value);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const endOfLocalDay = (value) => {
  const d = parseLocalDate(value);
  d.setHours(23, 59, 59, 999);
  return d;
};

export const daysInMonth = (year, month) => new Date(year, month, 0).getDate();

/** Day of month limited to what the month has (31 -> 28/29/30 when needed). */
export const clampDayToMonth = (year, month, day) =>
  Math.min(Math.max(Number(day) || 1, 1), daysInMonth(year, month));

/** { year, month } (1-12) shifted by `count` months. */
export const addMonthsToYearMonth = (year, month, count) => {
  const index = year * 12 + (month - 1) + count;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

/** Same day-of-month `count` months later, clamped (31/jan + 1 month = 28/feb, never 03/mar). */
export const addMonthsClamped = (date, count) => {
  const d = parseLocalDate(date);
  const { year, month } = addMonthsToYearMonth(d.getFullYear(), d.getMonth() + 1, count);
  const day = clampDayToMonth(year, month, d.getDate());
  return new Date(year, month - 1, day, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
};

/**
 * Window the app loads: from the 1st of `monthsBack` months ago to the LAST day of the month
 * `monthsAhead` months from now. Reading ahead is what keeps future-dated entries (agendados,
 * parcelas, recorrências do mês) from disappearing after a reload.
 */
export const getLoadWindow = (referenceDate = new Date(), monthsBack = 18, monthsAhead = 0) => {
  const ref = parseLocalDate(referenceDate);
  const startYm = addMonthsToYearMonth(ref.getFullYear(), ref.getMonth() + 1, -monthsBack);
  const endYm = addMonthsToYearMonth(ref.getFullYear(), ref.getMonth() + 1, monthsAhead);
  return {
    startDate: new Date(startYm.year, startYm.month - 1, 1, 0, 0, 0, 0),
    endDate: new Date(endYm.year, endYm.month, 0, 23, 59, 59, 999),
  };
};

export const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

export const monthKeyOfDate = (value) => {
  const d = parseLocalDate(value);
  return monthKey(d.getFullYear(), d.getMonth() + 1);
};
