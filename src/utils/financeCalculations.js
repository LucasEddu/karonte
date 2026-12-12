import { DEFAULT_CLASSIFICATIONS } from '../constants/categories.js';
import { resolveCategoryForTransaction } from './categoryModel.js';
import { getBudgetLimitByCategory, normalizeBudgets } from './budgetModel.js';
import { addMonthsToYearMonth, clampDayToMonth } from './dateUtils.js';
import { computeMonthSpendForecast } from './spendForecast.js';

export const getTransactionCategoryLabel = (transaction) =>
  transaction.categoryName || transaction.category || 'Outros';

export const filterTransactionsByPeriod = (transactions, month, year) =>
  transactions
    .filter((t) => {
      const d = new Date(t.date);
      return d.getMonth() + 1 === month && d.getFullYear() === year;
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));

export const computePeriodTotals = (transactions) => {
  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((acc, curr) => acc + curr.amount, 0);
  const totalExpense = transactions
    .filter((t) => t.type === 'expense')
    .reduce((acc, curr) => acc + curr.amount, 0);
  return { totalIncome, totalExpense, balance: totalIncome - totalExpense };
};

export const computeCategoryStats = (filteredTransactions, expenseCategories) => {
  const expenses = filteredTransactions.filter((t) => t.type === 'expense');
  return expenseCategories
    .map((cat) => ({
      name: cat,
      total: expenses
        .filter((t) => getTransactionCategoryLabel(t) === cat)
        .reduce((sum, item) => sum + item.amount, 0),
    }))
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total);
};

export const computeMonthlyEvolution = (transactions, referenceDate = new Date()) => {
  const data = [];
  for (let i = 5; i >= 0; i--) {
    const targetDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - i, 1);
    const tMonth = targetDate.getMonth() + 1;
    const tYear = targetDate.getFullYear();
    const monthTrans = transactions.filter((t) => {
      const d = new Date(t.date);
      return d.getMonth() + 1 === tMonth && d.getFullYear() === tYear;
    });
    const mIncome = monthTrans.filter((t) => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
    const mExpense = monthTrans.filter((t) => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
    data.push({
      name: targetDate.toLocaleString('pt-BR', { month: 'short' }).toUpperCase(),
      Receitas: mIncome,
      Despesas: mExpense,
      Saldo: mIncome - mExpense,
    });
  }
  return data;
};

export const computeTotalBudgetLimit = (budgets) => {
  const { limitsByName } = normalizeBudgets(budgets);
  return Object.values(limitsByName).reduce((sum, val) => sum + (Number(val) || 0), 0);
};

export const computeBudgetStats = (filteredTransactions, budgets, expenseCategories, customCategories = {}) => {
  const expenses = filteredTransactions.filter((t) => t.type === 'expense');
  return expenseCategories
    .map((cat) => {
      const { categoryId } = resolveCategoryForTransaction(cat, 'expense', customCategories);
      const limit = getBudgetLimitByCategory(budgets, categoryId, cat);
      const spent = expenses
        .filter((t) => getTransactionCategoryLabel(t) === cat)
        .reduce((sum, item) => sum + item.amount, 0);
      const percent = limit > 0 ? (spent / limit) * 100 : 0;
      return { name: cat, spent, limit, percent };
    })
    .filter((item) => item.limit > 0)
    .sort((a, b) => b.spent - a.spent);
};

export const getCategoryBudgetInfo = (budgets, catName, currentSpent, categoryId = null) => {
  const limit = categoryId
    ? getBudgetLimitByCategory(budgets, categoryId, catName)
    : getBudgetLimitByCategory(budgets, null, catName);
  if (limit === 0) return { limit: 0, pct: 0, isOver80: false, isOver100: false };
  const pct = (currentSpent / limit) * 100;
  return {
    limit,
    pct: Math.min(pct, 100),
    isOver80: pct >= 80,
    isOver100: pct > 100,
  };
};

export const computeRuleStats = (filteredTransactions, balance, classifications = {}) => {
  const expenses = filteredTransactions.filter((t) => t.type === 'expense');
  let needsSpent = 0;
  let wantsSpent = 0;
  let savingsSpent = 0;

  expenses.forEach((t) => {
    const cls = classifications[getTransactionCategoryLabel(t)] || DEFAULT_CLASSIFICATIONS[getTransactionCategoryLabel(t)] || 'wants';
    if (cls === 'needs') needsSpent += t.amount;
    else if (cls === 'savings') savingsSpent += t.amount;
    else wantsSpent += t.amount;
  });

  const savingsAmount = (balance > 0 ? balance : 0) + savingsSpent;
  const total = needsSpent + wantsSpent + savingsAmount;
  if (total === 0) {
    return { needsPct: 0, wantsPct: 0, savingsPct: 0, needsSpent: 0, wantsSpent: 0, savingsAmount: 0 };
  }

  return {
    needsPct: (needsSpent / total) * 100,
    wantsPct: (wantsSpent / total) * 100,
    savingsPct: (savingsAmount / total) * 100,
    needsSpent,
    wantsSpent,
    savingsAmount,
  };
};

// Month-end spend forecast. The model lives in spendForecast.js (single engine shared with the
// cash-flow forecast); kept here under the historical name used by the Hub and the chat.
export const computeForecast = (transactions, referenceDate = new Date(), options = {}) =>
  computeMonthSpendForecast(transactions, referenceDate, options);

/**
 * Closing instant (last ms of the closing day) of the invoice that closes in `month`/`year`.
 * A closing day that the month does not have (29-31 in February, 31 in April...) closes on the
 * month's last day; `new Date(y, m, 31)` would roll over into the next month and shift purchases
 * into the wrong invoice.
 */
export const getCardClosingDate = (closingDay, month, year) => {
  const { year: y, month: m } = addMonthsToYearMonth(year, month, 0);
  const day = clampDayToMonth(y, m, Number(closingDay) || 5);
  return new Date(y, m - 1, day, 23, 59, 59, 999);
};

/**
 * Invoice of the card that closes in `selectedMonth`/`selectedYear`:
 * purchases after the previous closing, up to and including this closing.
 *
 * - invoiceAmount: that invoice only.
 * - committedAmount: that invoice plus everything after it (later invoices and future
 *   installments already saved), i.e. what still weighs on the limit. There is no invoice
 *   payment in the app yet, so invoices before the selected one are assumed paid.
 * - availableLimit: limit - committedAmount.
 * - percentUsed: invoice / limit (alerts and the "fatura" bar); percentCommitted: committed / limit.
 */
export const getCardInvoiceStats = (card, transactionsList, selectedMonth, selectedYear) => {
  const limit = Number(card.limit) || 0;
  const closingDay = Number(card.closingDay) || 5;
  const closingDate = getCardClosingDate(closingDay, selectedMonth, selectedYear);
  const prevClosingDate = getCardClosingDate(closingDay, selectedMonth - 1, selectedYear);

  const cardExpenses = transactionsList.filter(
    (t) => t.type === 'expense' && t.paymentMethod === 'card' && t.cardId === card.id
  );

  const invoiceAmount = cardExpenses
    .filter((t) => {
      const tDate = new Date(t.date);
      return tDate > prevClosingDate && tDate <= closingDate;
    })
    .reduce((sum, t) => sum + t.amount, 0);

  const committedAmount = cardExpenses
    .filter((t) => new Date(t.date) > prevClosingDate)
    .reduce((sum, t) => sum + t.amount, 0);

  return {
    invoiceAmount,
    committedAmount,
    availableLimit: limit - committedAmount,
    percentUsed: limit > 0 ? (invoiceAmount / limit) * 100 : 0,
    percentCommitted: limit > 0 ? (committedAmount / limit) * 100 : 0,
  };
};
