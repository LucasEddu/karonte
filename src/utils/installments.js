/**
 * Installment model (pure functions, no Firebase).
 *
 * NEW purchases: every remaining installment is saved as a real transaction.
 *   - ids: `{installmentGroupId}_{n}` (deterministic, so saving twice never duplicates);
 *   - fields: isInstallment, installments (total), installmentNumber (n), installmentGroupId;
 *   - date: the entered date for the current installment, then +1 month each (day clamped,
 *     31/jan -> 28/feb, never 03/mar); each date is computed from the first one, so no drift.
 *   - Entering "3 of 10" creates installments 3 to 10 (1 and 2 were paid before the app).
 *   Because they are real, they count in the month's totals, budget and card invoice, and
 *   the screens must NOT project them again.
 *
 * LEGACY purchases (saved before this model: only the current installment, no
 * installmentGroupId): the following installments are still projected, but each series
 * is counted once, even if the user typed "2/10", "3/10"... as separate entries.
 */

import { addMonthsClamped, parseLocalDate } from './dateUtils.js';

export const MAX_INSTALLMENTS = 60;

const INSTALLMENT_SUFFIX = /\s*\(?\b\d{1,2}\s*\/\s*\d{1,2}\b\)?\s*$/;

const normalizeSeriesName = (description) =>
  String(description || '')
    .toLowerCase()
    .replace(INSTALLMENT_SUFFIX, '')
    .replace(/\s+/g, ' ')
    .trim();

export const isLegacyInstallment = (tx) =>
  Boolean(tx.isInstallment) &&
  Number(tx.installments) > 1 &&
  Number(tx.installmentNumber) >= 1 &&
  !tx.installmentGroupId;

/**
 * @param {object} base      transaction fields shared by every installment (no id)
 * @param {object} options   { groupId, total, current, firstDate }
 * @returns {object[]}       one document per installment from `current` to `total`, each with its `id`
 */
export const buildInstallmentGroup = (base, { groupId, total, current, firstDate }) => {
  const totalInt = Math.floor(Number(total));
  const currentInt = Math.floor(Number(current));
  if (!groupId) throw new Error('groupId is required');
  if (!(totalInt >= 2 && totalInt <= MAX_INSTALLMENTS)) {
    throw new Error(`O número de parcelas deve estar entre 2 e ${MAX_INSTALLMENTS}.`);
  }
  if (!(currentInt >= 1 && currentInt <= totalInt)) {
    throw new Error('A parcela atual deve estar entre 1 e o total de parcelas.');
  }

  const first = parseLocalDate(firstDate);
  const docs = [];
  for (let n = currentInt; n <= totalInt; n += 1) {
    const date = addMonthsClamped(first, n - currentInt);
    docs.push({
      ...base,
      id: `${groupId}_${n}`,
      date: date.toISOString(),
      displayDate: date.toLocaleDateString('pt-BR'),
      isInstallment: true,
      installments: totalInt,
      installmentNumber: n,
      installmentGroupId: groupId,
    });
  }
  return docs;
};

/** Members of the same installment group, ordered by installment number. */
export const getInstallmentGroupMembers = (transactions, tx) => {
  if (!tx?.installmentGroupId) return [];
  return transactions
    .filter((t) => t.installmentGroupId === tx.installmentGroupId)
    .sort((a, b) => Number(a.installmentNumber) - Number(b.installmentNumber));
};

/** Installments after this one in the same group (what "delete this and the next ones" removes). */
export const getFollowingInstallments = (transactions, tx) =>
  getInstallmentGroupMembers(transactions, tx).filter(
    (t) => Number(t.installmentNumber) > Number(tx.installmentNumber)
  );

/**
 * Installments still to come for LEGACY series, one entry per missing installment.
 * A series is identified by name (without "n/N"), amount, total and card.
 */
export const getLegacyInstallmentProjections = (transactions) => {
  const series = new Map();
  for (const tx of transactions) {
    if (!isLegacyInstallment(tx)) continue;
    const key = [
      normalizeSeriesName(tx.description),
      Number(tx.amount || 0).toFixed(2),
      Number(tx.installments),
      tx.cardId || '',
    ].join('|');
    if (!series.has(key)) series.set(key, []);
    series.get(key).push(tx);
  }

  const projections = [];
  for (const [key, members] of series.entries()) {
    const total = Number(members[0].installments);
    const present = new Set(members.map((m) => Number(m.installmentNumber)));
    const last = [...members].sort(
      (a, b) =>
        Number(b.installmentNumber) - Number(a.installmentNumber) ||
        parseLocalDate(b.date) - parseLocalDate(a.date)
    )[0];
    const lastN = Number(last.installmentNumber);

    for (let n = lastN + 1; n <= total; n += 1) {
      if (present.has(n)) continue;
      const date = addMonthsClamped(last.date, n - lastN);
      projections.push({
        id: `proj-inst-${last.id}-${n}`,
        seriesKey: key,
        rootId: last.id,
        root: last,
        installmentNumber: n,
        installments: total,
        year: date.getFullYear(),
        month: date.getMonth() + 1,
        date,
        amount: Number(last.amount) || 0,
        description: `${last.description} (${n}/${total})`,
      });
    }
  }
  return projections;
};

export const projectLegacyInstallmentsForMonth = (transactions, year, month) =>
  getLegacyInstallmentProjections(transactions).filter((p) => p.year === year && p.month === month);
