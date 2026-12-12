import { db } from '../config/firebase';
import {
  collection,
  doc,
  query,
  where,
  getDocs,
  writeBatch,
  arrayUnion,
} from 'firebase/firestore';
import { setTransactionsWithIds } from './transactionService';
import {
  RECURRENCE_LOOKBACK_MONTHS,
  getRecurringRoots,
  hasRecurrenceForMonth,
  buildRecurrenceClone,
  listMissingRecurrenceMonths,
  occurrenceMonthKey,
} from '../utils/recurrence.js';
import { monthKey } from '../utils/dateUtils.js';

// The pure rules live in utils/recurrence.js; re-exported so existing imports keep working.
export {
  getRecurringRoots,
  hasRecurrenceForMonth,
  buildRecurrenceClone,
  listMissingRecurrenceMonths,
};

const COLLECTION = 'transactions';
const BATCH_LIMIT = 450;

// Recurring roots older than the loaded window (18 months): fetched once per scope per session,
// so a rent registered 2 years ago keeps generating its monthly clone.
const olderRootsCache = new Map();

export const clearRecurringRootsCache = () => olderRootsCache.clear();

export const fetchRecurringRoots = async (userId, projectId = null) => {
  const key = `${userId}:${projectId || 'geral'}`;
  if (olderRootsCache.has(key)) return olderRootsCache.get(key);

  const constraints = [where('userId', '==', userId), where('isRecurring', '==', true)];
  if (projectId) constraints.push(where('projectId', '==', projectId));

  try {
    const snap = await getDocs(query(collection(db, COLLECTION), ...constraints));
    const roots = getRecurringRoots(
      snap.docs.map((d) => ({ id: d.id, ...d.data() })),
      userId,
      projectId
    );
    olderRootsCache.set(key, roots);
    return roots;
  } catch (error) {
    console.error('Erro ao buscar recorrências antigas:', error);
    return [];
  }
};

/** Occurrences of a series already stored (read right before writing, so nothing is overwritten). */
export const fetchOccurrences = async (rootId, userId) => {
  const snap = await getDocs(
    query(collection(db, COLLECTION), where('userId', '==', userId), where('parentId', '==', rootId))
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

/**
 * Creates the missing monthly clones (up to the current month) with deterministic ids.
 * Never overwrites: before writing a root's months it reads the occurrences that already exist
 * in the database (the screen may not have loaded them yet), and it writes nothing when nothing
 * is missing. Each month is its own write, so one failure does not drop the others.
 * Only the root's author generates its clones, and only inside the active scope.
 * `fetchExisting` / `writeOne` can be replaced (tests).
 */
export const persistMissingRecurrences = async ({
  userId,
  transactions,
  projectId = null,
  referenceDate = new Date(),
  extraRoots = [],
  fetchExisting = fetchOccurrences,
  writeOne = (clone) => setTransactionsWithIds([clone], projectId),
}) => {
  const known = new Map();
  [...extraRoots, ...transactions].forEach((t) => t?.id && known.set(t.id, t));

  const roots = getRecurringRoots([...known.values()], userId, projectId);
  const earliest = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - RECURRENCE_LOOKBACK_MONTHS, 1);
  const options = { earliest };

  const created = [];
  for (const root of roots) {
    let missing = listMissingRecurrenceMonths(root, [...known.values()], referenceDate, options);
    if (!missing.length) continue;

    try {
      const existing = await fetchExisting(root.id, userId);
      existing.forEach((t) => known.set(t.id, t));
    } catch (error) {
      console.error('Erro ao conferir ocorrências existentes:', error);
      continue; // cannot be sure nothing exists: do not write
    }
    missing = listMissingRecurrenceMonths(root, [...known.values()], referenceDate, options);

    for (const { year, month } of missing) {
      try {
        const saved = await writeOne(buildRecurrenceClone(root, year, month));
        created.push(...saved);
        saved.forEach((t) => known.set(t.id, t));
      } catch (error) {
        console.error(`Erro ao gerar recorrência ${root.id} ${year}-${month}:`, error);
      }
    }
  }
  return created;
};

/** Loads older roots and generates clones. Used by the app effect. */
export const syncRecurrences = async ({ userId, transactions, projectId = null, referenceDate = new Date() }) => {
  const extraRoots = await fetchRecurringRoots(userId, projectId);
  return persistMissingRecurrences({ userId, transactions, projectId, referenceDate, extraRoots });
};

/**
 * Deletes ONE occurrence of a series and remembers it on the root (`skippedMonths`),
 * in the same batch, so reloading never recreates it. Falls back to a plain delete when
 * the root no longer exists (then nothing can recreate it anyway).
 * @returns {{ rootId: string|null, skippedMonth: string|null }}
 */
export const deleteRecurrenceOccurrence = async (tx) => {
  const rootId = tx.parentId;
  const skippedMonth = occurrenceMonthKey(tx);
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTION, rootId), { skippedMonths: arrayUnion(skippedMonth) });
  batch.delete(doc(db, COLLECTION, tx.id));
  try {
    await batch.commit();
    olderRootsCache.clear(); // roots changed: do not serve a stale copy
    return { rootId, skippedMonth };
  } catch (error) {
    // Root gone or not writable: try the plain delete (it throws if that is not allowed either).
    const fallback = writeBatch(db);
    fallback.delete(doc(db, COLLECTION, tx.id));
    await fallback.commit();
    console.warn('Ocorrência excluída sem registrar exceção (raiz indisponível):', error?.message);
    return { rootId: null, skippedMonth: null };
  }
};

/**
 * Ends a series after `year`/`month` (that month is the last one). Existing entries stay.
 */
export const endRecurrenceSeries = async (rootId, year, month) => {
  const lastMonth = monthKey(year, month);
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTION, rootId), { recurrenceEnd: lastMonth });
  await batch.commit();
  olderRootsCache.clear();
  return { recurrenceEnd: lastMonth };
};

/**
 * Deletes the root and every generated occurrence (`ids`: the clones' ids known to the caller).
 * Deleting only the root already stops the series; this also erases its history.
 */
export const deleteRecurrenceSeries = async (rootId, occurrenceIds = []) => {
  const ids = [...new Set([rootId, ...occurrenceIds].filter(Boolean))];
  for (let offset = 0; offset < ids.length; offset += BATCH_LIMIT) {
    const batch = writeBatch(db);
    ids.slice(offset, offset + BATCH_LIMIT).forEach((id) => batch.delete(doc(db, COLLECTION, id)));
    await batch.commit();
  }
  olderRootsCache.clear();
  return { deleted: ids.length };
};
