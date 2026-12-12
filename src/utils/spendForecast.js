/**
 * Spend forecast engine: the ONE place that decides how much "variable" spending a month will have.
 * Used by the Hub card, the chat assistant (both through `calculateForecast`, see
 * hooks/useFinanceDerived.js -> utils/periodWindows.js -> financeCalculations.computeForecast)
 * and by the cash-flow forecast (utils/cashFlowForecast.js).
 *
 * ## Model
 *   month total = what is already in the month (paid or scheduled, any day)
 *               + daily VARIABLE average of the last 3 full months x days still to come.
 *
 * "Variable" excludes fixed commitments, because those are already (or will be) real entries:
 * recurring roots and their clones (`isRecurring` / `parentId`), and installments
 * (`isInstallment` / `installmentGroupId`). Counting them in the average too would charge them twice.
 *
 * ## API
 *   isFixedCommitment(tx) -> boolean
 *
 *   computeSpendBaseline(transactions, referenceDate?, { excludeTx? })
 *     -> { totalDays, totalSpent, variableSpent,
 *          dailyAverage, monthlyAverage,                 // all expenses (the "usual month", x30 days)
 *          dailyVariableAverage, monthlyVariableAverage, // variable only (x30 days)
 *          variableMonthAverage }                        // variable only, true mean of the 3 months
 *     `referenceDate` picks the month; the 3 full months BEFORE it are the base. `excludeTx(tx)` removes
 *     more entries from the variable part (the cash flow passes detected subscriptions, which it
 *     projects separately).
 *
 *   computeMonthSpendForecast(transactions, referenceDate?, { daysRemaining?, excludeTx? })
 *     -> { currentMonthSpent, monthlyAverage, forecastAmount, variationPct, isHigh,
 *          dailyVariableAverage, daysRemaining }
 *     `daysRemaining` defaults to the days left after `referenceDate` in its month; pass 0 for a
 *     closed month and the month length for a future one. `transactions` may hold any months:
 *     the function picks what it needs. Scheduled entries of the month (future-dated clones,
 *     installments) are part of `currentMonthSpent`.
 */

const DAY_MS = 86400000;

export const isFixedCommitment = (tx) =>
  Boolean(tx?.isRecurring || tx?.parentId || tx?.isInstallment || tx?.installmentGroupId);

const isExpense = (tx) => tx?.type === 'expense';
const amountOf = (tx) => Number(tx?.amount) || 0;

export const computeSpendBaseline = (transactions = [], referenceDate = new Date(), { excludeTx } = {}) => {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1;
  const monthStart = new Date(year, month - 1, 1);
  const from = new Date(year, month - 4, 1);
  const totalDays = Math.max(Math.round((monthStart - from) / DAY_MS), 1);

  let totalSpent = 0;
  let variableSpent = 0;
  for (const tx of transactions) {
    if (!isExpense(tx)) continue;
    const d = new Date(tx.date);
    if (!(d >= from && d < monthStart)) continue;
    const value = amountOf(tx);
    totalSpent += value;
    if (!isFixedCommitment(tx) && !(excludeTx && excludeTx(tx))) variableSpent += value;
  }

  const dailyAverage = totalSpent / totalDays;
  const dailyVariableAverage = variableSpent / totalDays;
  return {
    totalDays,
    totalSpent,
    variableSpent,
    dailyAverage,
    monthlyAverage: dailyAverage * 30,
    dailyVariableAverage,
    monthlyVariableAverage: dailyVariableAverage * 30,
    variableMonthAverage: variableSpent / 3,
  };
};

export const computeMonthSpendForecast = (transactions = [], referenceDate = new Date(), options = {}) => {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1;

  const currentMonthSpent = transactions
    .filter((tx) => {
      if (!isExpense(tx)) return false;
      const d = new Date(tx.date);
      return d.getMonth() + 1 === month && d.getFullYear() === year;
    })
    .reduce((sum, tx) => sum + amountOf(tx), 0);

  const baseline = computeSpendBaseline(transactions, referenceDate, { excludeTx: options.excludeTx });

  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const daysRemaining = options.daysRemaining ?? (lastDayOfMonth - referenceDate.getDate());
  const forecastAmount = currentMonthSpent + baseline.dailyVariableAverage * Math.max(daysRemaining, 0);

  const { monthlyAverage } = baseline;
  const variationPct = monthlyAverage > 0 ? ((forecastAmount - monthlyAverage) / monthlyAverage) * 100 : 0;

  return {
    currentMonthSpent,
    monthlyAverage,
    forecastAmount,
    variationPct,
    isHigh: variationPct > 15,
    dailyVariableAverage: baseline.dailyVariableAverage,
    daysRemaining,
  };
};
