import { getScopeKey, getScopeCache, setWindowTransactions, getAllCachedTransactions, hasWindowTransactions } from './dataCache.js';
import { getTransactionsForDateWindow, getTransactionsForMonths } from '../services/transactionService.js';
import { getLoadWindow, startOfLocalDay, endOfLocalDay } from './dateUtils.js';

export const getDefaultMonthsBack = () => 18;

/** How far ahead the app reads. Future-dated entries (parcelas, agendados) live inside it. */
export const getDefaultMonthsAhead = () => 60;

export const getWindowForMonthsBack = (
  monthsBack = getDefaultMonthsBack(),
  referenceDate = new Date(),
  monthsAhead = getDefaultMonthsAhead()
) => getLoadWindow(referenceDate, monthsBack, monthsAhead);

export async function loadTransactionsForScope({
  userId,
  projectId = null,
  monthsBack = getDefaultMonthsBack(),
  monthsAhead = getDefaultMonthsAhead(),
  referenceDate = new Date(),
  force = false,
}) {
  const scopeKey = getScopeKey(userId, projectId);
  const cache = getScopeCache(scopeKey);
  const { startDate, endDate } = getWindowForMonthsBack(monthsBack, referenceDate, monthsAhead);

  if (!force && hasWindowTransactions(cache, startDate, endDate)) {
    return getAllCachedTransactions(cache);
  }

  const txs = await getTransactionsForMonths({
    userId,
    projectId,
    monthsBack,
    monthsAhead,
    referenceDate,
  });

  setWindowTransactions(cache, startDate, endDate, txs);
  return getAllCachedTransactions(cache);
}

export async function loadTransactionsForImportWindow({
  userId,
  projectId = null,
  startDate,
  endDate,
  inMemoryTransactions = [],
}) {
  const scopeKey = getScopeKey(userId, projectId);
  const cache = getScopeCache(scopeKey);

  if (hasWindowTransactions(cache, startDate, endDate)) {
    return getAllCachedTransactions(cache);
  }

  const cached = getAllCachedTransactions(cache);
  const source = inMemoryTransactions.length ? inMemoryTransactions : cached;
  const minDate = startOfLocalDay(startDate);
  const maxDate = endOfLocalDay(endDate);

  // Memory only stands in for the database when the import window lies inside what the app loaded.
  const loaded = getWindowForMonthsBack();
  const insideLoadedWindow = minDate >= loaded.startDate && maxDate <= loaded.endDate;
  const hasCoverage = insideLoadedWindow && source.length > 0;

  if (hasCoverage) {
    const filtered = source.filter((tx) => {
      const d = new Date(tx.date);
      return d >= minDate && d <= maxDate;
    });

    if (filtered.length > 0) {
      setWindowTransactions(cache, startDate, endDate, filtered);
      return getAllCachedTransactions(cache);
    }
  }

  const txs = await getTransactionsForDateWindow({
    userId,
    projectId,
    startDate,
    endDate,
  });

  setWindowTransactions(cache, startDate, endDate, txs);
  return getAllCachedTransactions(cache);
}
