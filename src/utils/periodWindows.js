import { computeMonthlyEvolution, computeForecast } from './financeCalculations.js';
import { filterTransactionsInMemory } from './dataCache.js';

/** Last calendar day of the given month (month is 1-12). */
export const getMonthEnd = (month, year) => new Date(year, month, 0);

/**
 * Six-month chart data ending at the selected month.
 * The window covers the FULL selected month (until its last day), not just day 1.
 */
export const computeMonthlyEvolutionForPeriod = (transactions, month, year) => {
  const start = new Date(year, month - 6, 1);
  const end = getMonthEnd(month, year);
  const windowTxs = filterTransactionsInMemory(transactions, { startDate: start, endDate: end });
  return computeMonthlyEvolution(windowTxs, new Date(year, month - 1, 1));
};

/**
 * Month-end projection for the selected month.
 * - current month: spent so far + daily average * days left after today
 * - past month: the real total (nothing left to project)
 * - future month: the daily average for the whole month
 * The data window is the 3 full months before + the whole selected month.
 */
export const computeForecastForPeriod = (transactions, month, year, today = new Date()) => {
  const start = new Date(year, month - 4, 1);
  const end = getMonthEnd(month, year);
  const windowTxs = filterTransactionsInMemory(transactions, { startDate: start, endDate: end });
  const monthStart = new Date(year, month - 1, 1);
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lastDay = end.getDate();

  if (todayStart > end) {
    return computeForecast(windowTxs, monthStart, { daysRemaining: 0 });
  }
  if (todayStart < monthStart) {
    return computeForecast(windowTxs, monthStart, { daysRemaining: lastDay });
  }
  return computeForecast(windowTxs, todayStart);
};

/**
 * Years for the period selector: from the year before the current one (or the oldest
 * transaction) up to current + 2 (or the latest transaction, e.g. installments in 2028).
 * Always contains the selected year.
 */
export const getYearOptions = (transactions = [], selectedYear, now = new Date()) => {
  const current = now.getFullYear();
  let min = current - 1;
  let max = current + 2;
  for (const t of transactions) {
    const y = new Date(t.date).getFullYear();
    if (Number.isNaN(y)) continue;
    if (y < min) min = y;
    if (y > max) max = y;
  }
  if (selectedYear < min) min = selectedYear;
  if (selectedYear > max) max = selectedYear;
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
};
