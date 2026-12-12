/**
 * Cash-flow forecast: month by month balance for the coming months.
 *
 * What goes into each future month (nothing is counted twice):
 *  1. Scheduled entries already saved with a date in that month (installments saved by the
 *     new model, future-dated entries). Income and expense.
 *  2. Recurring roots (income AND expense) that have no clone/real entry in that month yet,
 *     unless the month was skipped or the series ended (utils/recurrence.js).
 *  3. Remaining installments of LEGACY purchases (no installmentGroupId), one series counted once.
 *  4. Detected subscriptions, except those already covered by a recurring root or a real entry
 *     of that month (a subscription is never counted together with its own recurrence).
 *  5. Variable spending baseline (utils/spendForecast.js): mean of the last 3 full months,
 *     WITHOUT fixed commitments (recurring, installments) and WITHOUT the subscriptions above.
 */

import { getTransactionCategoryLabel, getCardInvoiceStats } from './financeCalculations.js';
import {
  getRecurringRoots,
  hasRecurrenceForMonth,
  isMonthSkipped,
  isSeriesEnded,
} from './recurrence.js';
import { projectLegacyInstallmentsForMonth } from './installments.js';
import { computeSpendBaseline } from './spendForecast.js';
import { descriptionsAreSimilar } from './subscriptionDetection.js';
import { addMonthsToYearMonth, parseLocalDate } from './dateUtils.js';

const addMonths = addMonthsToYearMonth;

const monthLabel = (month, year) => {
  const d = new Date(year, month - 1, 1);
  return d.toLocaleString('pt-BR', { month: 'short' }).toUpperCase();
};

const inMonth = (tx, year, month) => {
  const d = parseLocalDate(tx.date);
  return d.getFullYear() === year && d.getMonth() + 1 === month;
};

const isActiveSubscription = (sub) =>
  sub.status !== 'ignored' && (Number(sub.averageAmount ?? sub.amount) || 0) > 0;

const subscriptionName = (sub) => sub.merchant || sub.name || '';

export const projectRecurringTransactions = (transactions, year, month) => {
  const projected = [];
  for (const root of getRecurringRoots(transactions)) {
    if (hasRecurrenceForMonth(transactions, root.id, year, month, root.userId)) continue;
    if (isMonthSkipped(root, year, month) || isSeriesEnded(root, year, month)) continue;

    const rootDate = parseLocalDate(root.date);
    // The root's own month (and earlier) is already real: only later months are projected.
    if (year < rootDate.getFullYear() || (year === rootDate.getFullYear() && month <= rootDate.getMonth() + 1)) continue;

    projected.push({
      id: `proj-rec-${root.id}-${year}-${month}`,
      type: root.type,
      amount: Number(root.amount) || 0,
      description: root.description,
      categoryName: getTransactionCategoryLabel(root),
      source: 'recurring',
    });
  }
  return projected;
};

export const projectInstallments = (transactions, year, month) =>
  projectLegacyInstallmentsForMonth(transactions, year, month).map((p) => ({
    id: p.id,
    type: 'expense',
    amount: p.amount,
    description: p.description,
    categoryName: getTransactionCategoryLabel(p.root),
    source: 'installment',
  }));

/** Entries already saved for the month (installments of the new model, future-dated entries). */
export const projectScheduledTransactions = (transactions, year, month) =>
  transactions
    .filter((t) => (t.type === 'income' || t.type === 'expense') && inMonth(t, year, month))
    .map((t) => ({
      id: `sched-${t.id}`,
      type: t.type,
      amount: Number(t.amount) || 0,
      description: t.description,
      categoryName: getTransactionCategoryLabel(t),
      source: 'scheduled',
    }));

/**
 * Subscriptions for the month. When `transactions` is given, a subscription already covered by a
 * recurring root or by a real expense of that month is left out (no double counting).
 */
export const projectSubscriptions = (subscriptions = [], year, month, transactions = []) => {
  const recurringExpenseRoots = getRecurringRoots(transactions).filter((r) => r.type === 'expense');
  const monthExpenses = transactions.filter((t) => t.type === 'expense' && inMonth(t, year, month));

  const projected = [];
  for (const sub of subscriptions) {
    if (!isActiveSubscription(sub)) continue;
    const name = subscriptionName(sub);
    if (recurringExpenseRoots.some((r) => descriptionsAreSimilar(r.description, name))) continue;
    if (monthExpenses.some((t) => descriptionsAreSimilar(t.description, name))) continue;

    projected.push({
      id: `proj-sub-${sub.id || sub.merchant}-${year}-${month}`,
      type: 'expense',
      amount: Number(sub.averageAmount ?? sub.amount) || 0,
      description: sub.name || sub.merchant || 'Assinatura',
      categoryName: sub.categoryName || 'Outros',
      source: 'subscription',
    });
  }
  return projected;
};

const makeSubscriptionMatcher = (subscriptions = []) => {
  const names = subscriptions.filter(isActiveSubscription).map(subscriptionName).filter(Boolean);
  if (!names.length) return undefined;
  return (tx) => names.some((name) => descriptionsAreSimilar(tx.description, name));
};

/**
 * Variable spend baseline (see spendForecast.js), without detected subscriptions.
 * `daily` is the same rate the Hub/chat forecast uses for the days left in the month, so both
 * screens agree; `monthly` (x30) is only the figure shown on the cash-flow screen.
 */
const computeVariableExpenseBaseline = (transactions, referenceDate = new Date(), subscriptions = []) => {
  const base = computeSpendBaseline(transactions, referenceDate, {
    excludeTx: makeSubscriptionMatcher(subscriptions),
  });
  return { daily: base.dailyVariableAverage, monthly: base.monthlyVariableAverage };
};

export const projectFutureTransactions = ({
  transactions = [],
  subscriptions = [],
  year,
  month,
  variableExpenseBaseline = 0,
}) => {
  const scheduled = projectScheduledTransactions(transactions, year, month);
  const recurring = projectRecurringTransactions(transactions, year, month);
  const installments = projectInstallments(transactions, year, month);
  const subs = projectSubscriptions(subscriptions, year, month, transactions);

  const sum = (list, type) => list.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);

  const scheduledIncome = sum(scheduled, 'income');
  const scheduledExpense = sum(scheduled, 'expense');
  const recurringIncome = sum(recurring, 'income');
  const recurringExpense = sum(recurring, 'expense');
  const installmentExpense = installments.reduce((s, t) => s + t.amount, 0);
  const subscriptionExpense = subs.reduce((s, t) => s + t.amount, 0);
  const variableExpense = variableExpenseBaseline;

  const projectedIncome = scheduledIncome + recurringIncome;
  const projectedExpenses =
    scheduledExpense + recurringExpense + installmentExpense + subscriptionExpense + variableExpense;
  const projectedBalance = projectedIncome - projectedExpenses;

  return {
    month,
    year,
    label: monthLabel(month, year),
    projectedIncome,
    projectedExpenses,
    projectedBalance,
    breakdown: {
      recurringIncome,
      recurringExpense,
      scheduledIncome,
      scheduledExpense,
      installmentExpense,
      subscriptionExpense,
      variableExpense,
    },
    items: [...scheduled, ...recurring, ...installments, ...subs],
  };
};

export const calculateForecastSummary = (months = []) => {
  if (!months.length) {
    return {
      totalProjectedIncome: 0,
      totalProjectedExpenses: 0,
      totalProjectedBalance: 0,
      bestMonth: null,
      worstMonth: null,
      averageMonthlyBalance: 0,
    };
  }

  const totalProjectedIncome = months.reduce((s, m) => s + m.projectedIncome, 0);
  const totalProjectedExpenses = months.reduce((s, m) => s + m.projectedExpenses, 0);
  const totalProjectedBalance = totalProjectedIncome - totalProjectedExpenses;

  const sorted = [...months].sort((a, b) => b.projectedBalance - a.projectedBalance);
  return {
    totalProjectedIncome,
    totalProjectedExpenses,
    totalProjectedBalance,
    bestMonth: sorted[0],
    worstMonth: sorted[sorted.length - 1],
    averageMonthlyBalance: totalProjectedBalance / months.length,
  };
};

const buildCategoryGrowthAlerts = (transactions, months, referenceDate = new Date()) => {
  const alerts = [];
  const categoryTotals = {};

  months.forEach((m) => {
    m.items.filter((i) => i.type === 'expense').forEach((item) => {
      const cat = item.categoryName || 'Outros';
      categoryTotals[cat] = (categoryTotals[cat] || 0) + item.amount;
    });
  });

  const avgMonths = 3;
  const historical = {};
  for (let i = 1; i <= avgMonths; i += 1) {
    const ref = addMonths(referenceDate.getFullYear(), referenceDate.getMonth() + 1, -i);
    transactions
      .filter((t) => {
        const d = new Date(t.date);
        return t.type === 'expense' && d.getFullYear() === ref.year && d.getMonth() + 1 === ref.month;
      })
      .forEach((t) => {
        const cat = getTransactionCategoryLabel(t);
        historical[cat] = (historical[cat] || 0) + (Number(t.amount) || 0);
      });
  }

  Object.entries(categoryTotals).forEach(([cat, projectedTotal]) => {
    const histAvg = (historical[cat] || 0) / avgMonths;
    const projectedAvg = projectedTotal / Math.max(months.length, 1);
    if (histAvg > 0 && projectedAvg > histAvg * 1.25) {
      const growth = ((projectedAvg - histAvg) / histAvg) * 100;
      alerts.push({
        type: 'category_growth',
        severity: growth > 50 ? 'high' : 'moderate',
        message: `${cat} com crescimento previsto de ${growth.toFixed(0)}%`,
        category: cat,
        growthPct: growth,
      });
    }
  });

  return alerts;
};

const buildCardAlerts = (creditCards = [], transactions = [], months = [], referenceDate = new Date()) => {
  const alerts = [];
  const refMonth = referenceDate.getMonth() + 1;
  const refYear = referenceDate.getFullYear();

  creditCards.forEach((card) => {
    const stats = getCardInvoiceStats(card, transactions, refMonth, refYear);
    const limit = Number(card.limit) || 0;
    if (limit > 0 && stats.invoiceAmount > limit) {
      alerts.push({
        type: 'card_over_limit',
        severity: 'high',
        message: `Fatura ${card.name} acima do limite (R$ ${stats.invoiceAmount.toFixed(0)} / R$ ${limit.toFixed(0)})`,
        cardId: card.id,
        cardName: card.name,
      });
    } else if (limit > 0 && stats.percentUsed > 80) {
      alerts.push({
        type: 'card_near_limit',
        severity: 'moderate',
        message: `Fatura ${card.name} usando ${stats.percentUsed.toFixed(0)}% do limite`,
        cardId: card.id,
        cardName: card.name,
      });
    }
  });

  return alerts;
};

export const buildCashFlowForecast = ({
  transactions = [],
  creditCards = [],
  subscriptions = [],
  monthsAhead = 6,
  referenceDate = new Date(),
}) => {
  const variableBaseline = computeVariableExpenseBaseline(transactions, referenceDate, subscriptions);
  const dailyVariable = variableBaseline.daily;
  const months = [];

  for (let i = 1; i <= monthsAhead; i += 1) {
    const { year, month } = addMonths(
      referenceDate.getFullYear(),
      referenceDate.getMonth() + 1,
      i
    );
    months.push(
      projectFutureTransactions({
        transactions,
        subscriptions,
        year,
        month,
        variableExpenseBaseline: dailyVariable * new Date(year, month, 0).getDate(),
      })
    );
  }

  const summary = calculateForecastSummary(months);
  const alerts = [];

  months.forEach((m) => {
    if (m.projectedBalance < 0) {
      alerts.push({
        type: 'negative_balance',
        severity: 'high',
        message: `Saldo negativo previsto em ${m.label}/${m.year}`,
        month: m.month,
        year: m.year,
        balance: m.projectedBalance,
      });
    }
  });

  if (summary.totalProjectedExpenses > summary.totalProjectedIncome && summary.totalProjectedIncome > 0) {
    alerts.push({
      type: 'expenses_above_income',
      severity: 'high',
      message: 'Despesas previstas superam receitas no período',
    });
  }

  alerts.push(...buildCategoryGrowthAlerts(transactions, months, referenceDate));
  alerts.push(...buildCardAlerts(creditCards, transactions, months, referenceDate));

  const chartData = months.map((m) => ({
    name: m.label,
    Receitas: m.projectedIncome,
    Despesas: m.projectedExpenses,
    Saldo: m.projectedBalance,
  }));

  return {
    months,
    summary,
    alerts,
    chartData,
    variableExpenseBaseline: variableBaseline.monthly,
    monthsAhead,
  };
};

export const getNextMonthForecast = (forecast) => forecast.months[0] || null;
