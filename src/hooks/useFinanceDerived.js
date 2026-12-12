import { useMemo } from 'react';
import {
  filterTransactionsByPeriod,
  computePeriodTotals,
  computeCategoryStats,
  computeTotalBudgetLimit,
  computeBudgetStats,
  computeRuleStats,
} from '../utils/financeCalculations';
import { computeMonthlyEvolutionForPeriod, computeForecastForPeriod } from '../utils/periodWindows.js';

export function useFinanceDerived({
  transactions,
  budgets,
  selectedMonth,
  selectedYear,
  expenseCategories,
  classifications,
  customCategories,
}) {
  const filteredTransactions = useMemo(
    () => filterTransactionsByPeriod(transactions, selectedMonth, selectedYear),
    [transactions, selectedMonth, selectedYear]
  );

  const { totalIncome, totalExpense, balance } = useMemo(
    () => computePeriodTotals(filteredTransactions),
    [filteredTransactions]
  );

  const categoryStats = useMemo(
    () => computeCategoryStats(filteredTransactions, expenseCategories),
    [filteredTransactions, expenseCategories]
  );

  const monthlyEvolutionData = useMemo(
    () => computeMonthlyEvolutionForPeriod(transactions, selectedMonth, selectedYear),
    [transactions, selectedMonth, selectedYear]
  );

  const totalBudgetLimit = useMemo(() => computeTotalBudgetLimit(budgets), [budgets]);

  const budgetStats = useMemo(
    () => computeBudgetStats(filteredTransactions, budgets, expenseCategories, customCategories),
    [filteredTransactions, budgets, expenseCategories, customCategories]
  );

  const ruleStats = useMemo(
    () => computeRuleStats(filteredTransactions, balance, classifications),
    [filteredTransactions, balance, classifications]
  );

  const calculateForecast = () =>
    computeForecastForPeriod(transactions, selectedMonth, selectedYear);

  return {
    filteredTransactions,
    totalIncome,
    totalExpense,
    balance,
    categoryStats,
    monthlyEvolutionData,
    totalBudgetLimit,
    budgetStats,
    ruleStats,
    calculateForecast,
  };
}
