/**
 * Recurrence model (pure functions, no Firebase).
 *
 * - A recurring "root" is a transaction with `isRecurring: true` and no `parentId`.
 * - Each month after the root's month gets ONE clone with the deterministic id
 *   `{rootId}_{AAAA-MM}` (see recurrenceCloneId). The clone is written with setDoc, so
 *   generating the same month twice (reload, two tabs, two devices) overwrites the same
 *   document instead of duplicating it.
 * - Clones are generated up to and including the CURRENT month, even when the day is
 *   still in the future (the loader reads future dates, so they come back on reload).
 * - Exceptions live on the root, so they survive reloads:
 *     root.skippedMonths  = ['2026-12', ...]  occurrences the user deleted (never recreated)
 *     root.recurrenceEnd  = '2026-11'         last month of the series (nothing after it)
 *   Deleting the root itself also ends the series (no root, no clones).
 */

import { clampDayToMonth, monthKey, parseLocalDate } from './dateUtils.js';

/** Window (months back) the app loads; recurrences are never generated before it. */
export const RECURRENCE_LOOKBACK_MONTHS = 18;

const MAX_MONTHS_PER_ROOT = 600;

export const recurrenceCloneId = (rootId, year, month) => `${rootId}_${monthKey(year, month)}`;

// 'geral' is the legacy marker of the personal scope, never a project.
const isInScope = (tx, projectId) =>
  projectId && projectId !== 'geral' ? tx.projectId === projectId : !tx.projectId || tx.projectId === 'geral';

/**
 * Roots created by `userId` in the given scope. The scope filter keeps data of another
 * project from being cloned into the active one while the screen is switching projects.
 * Pass `projectId: undefined` to skip the scope filter (read-only projections).
 */
export const getRecurringRoots = (transactions, userId, projectId) =>
  transactions.filter(
    (t) =>
      t.isRecurring &&
      !t.parentId &&
      (userId === undefined || t.userId === userId) &&
      (projectId === undefined || isInScope(t, projectId))
  );

/**
 * True when the month already has an occurrence of the series. An id match only counts when the
 * document really is a child of this root (same parentId) and, when `ownerUid` is given, written by
 * the root's author: a foreign document squatting on the id must not hide a missing month.
 */
export const hasRecurrenceForMonth = (transactions, parentId, year, month, ownerUid) => {
  const cloneId = recurrenceCloneId(parentId, year, month);
  return transactions.some((t) => {
    if (t.parentId !== parentId) return false;
    if (ownerUid !== undefined && t.userId !== ownerUid) return false;
    if (t.id === cloneId) return true;
    const d = parseLocalDate(t.date);
    return d.getFullYear() === year && d.getMonth() + 1 === month;
  });
};

export const isMonthSkipped = (root, year, month) =>
  Array.isArray(root?.skippedMonths) && root.skippedMonths.includes(monthKey(year, month));

/** True when the series was ended before this month ('AAAA-MM' strings sort correctly). */
export const isSeriesEnded = (root, year, month) =>
  Boolean(root?.recurrenceEnd) && monthKey(year, month) > String(root.recurrenceEnd);

export const buildRecurrenceClone = (root, year, month) => {
  const rootDate = parseLocalDate(root.date);
  const targetDay = clampDayToMonth(year, month, rootDate.getDate());
  const targetDate = new Date(year, month - 1, targetDay, 12, 0, 0);

  // eslint-disable-next-line no-unused-vars
  const { id, skippedMonths, recurrenceEnd, updatedAt, updatedByUid, createdAt, projectId, ...rest } = root;
  // 'geral' is the legacy marker of the personal scope: clones of such a root are plain personal records.
  const scoped = projectId && projectId !== 'geral' ? { projectId } : {};
  return {
    ...rest,
    ...scoped,
    id: recurrenceCloneId(root.id, year, month),
    parentId: root.id,
    date: targetDate.toISOString(),
    displayDate: targetDate.toLocaleDateString('pt-BR'),
    isRecurring: false,
  };
};

/**
 * Months (after the root's month, up to the reference month, inclusive) that still need a clone.
 * @param {{earliest?: Date}} options  months before `earliest` are ignored (outside the loaded window)
 */
export const listMissingRecurrenceMonths = (root, transactions, referenceDate = new Date(), options = {}) => {
  const rootDate = parseLocalDate(root.date);
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;
  const earliestKey = options.earliest
    ? monthKey(options.earliest.getFullYear(), options.earliest.getMonth() + 1)
    : null;
  const missing = [];

  let year = rootDate.getFullYear();
  let month = rootDate.getMonth() + 1;

  for (let guard = 0; guard < MAX_MONTHS_PER_ROOT; guard += 1) {
    if (year > currentYear || (year === currentYear && month >= currentMonth)) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    if (isSeriesEnded(root, year, month)) break;
    if (earliestKey && monthKey(year, month) < earliestKey) continue;
    if (isMonthSkipped(root, year, month)) continue;
    if (hasRecurrenceForMonth(transactions, root.id, year, month, root.userId)) continue;
    // `key` keeps the historical unpadded format; `monthKey` is the stored 'AAAA-MM' form.
    missing.push({ year, month, key: `${year}-${month}`, monthKey: monthKey(year, month) });
  }

  return missing;
};

/** Month key ('AAAA-MM') of an occurrence, used to record a skipped month on its root. */
export const occurrenceMonthKey = (tx) => {
  const d = parseLocalDate(tx.date);
  return monthKey(d.getFullYear(), d.getMonth() + 1);
};
