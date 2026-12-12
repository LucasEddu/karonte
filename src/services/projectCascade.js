/**
 * Deletes everything that belongs to a project, so deleting the project leaves no orphans
 * (and no personal data retained for nothing - LGPD).
 *
 * It takes the Firestore instance as a parameter (no import of the app config) so the same
 * code runs in the app and in the rules tests against the emulator.
 *
 * Order matters: the rules decide every delete by reading the project document
 * (owner / role), so the project document goes LAST (projectService.deleteProject does it,
 * together with the deletedProjects marker). If anything fails here, the project still exists
 * and the owner can simply try again.
 *
 * Covered: transactions, tasks, creditCards, importBatches (lotes), purchaseInvoices (notas),
 * activityLogs, savingsScenarios (cenários), budgets, projectInvites and the project's
 * subscription items (userSubscriptions/{uid}/items) of every member, including removed ones.
 * Not covered (cannot be reached by the rules): `insights` cache of other members.
 */

import {
  collection,
  doc,
  query,
  where,
  limit,
  getDocs,
  writeBatch,
} from 'firebase/firestore';

const CHUNK = 400;
const MAX_ROUNDS = 1000;

/** Top-level collections whose documents carry `projectId`. */
export const PROJECT_COLLECTIONS = [
  'transactions',
  'tasks',
  'creditCards',
  'importBatches',
  'purchaseInvoices',
  'activityLogs',
  'savingsScenarios',
];

/** Owner, current members and removed members: everyone who may have written project data. */
export const getProjectMemberUids = (project) => {
  const uids = new Set();
  if (project?.userId) uids.add(project.userId);
  (project?.collaborators || []).forEach((uid) => uids.add(uid));
  Object.keys(project?.removedMembers || {}).forEach((uid) => uids.add(uid));
  Object.keys(project?.collaboratorRoles || {}).forEach((uid) => uids.add(uid));
  return [...uids];
};

/** Deletes, in chunks, every document of the collection matching the filters. Returns the count. */
const deleteMatching = async (db, collectionRef, filters) => {
  let deleted = 0;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const snap = await getDocs(query(collectionRef, ...filters, limit(CHUNK)));
    if (snap.empty) return deleted;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    deleted += snap.size;
  }
  throw new Error('Exclusão do projeto interrompida: volume de dados acima do esperado.');
};

/**
 * @param {import('firebase/firestore').Firestore} db
 * @param {{ id: string, userId: string, collaborators?: string[], removedMembers?: object, collaboratorRoles?: object }} project
 * @param {string} actorUid  the project owner (the only one the rules allow to run this)
 * @returns {Promise<Record<string, number>>} documents deleted per collection
 */
export const deleteProjectData = async (db, project, actorUid) => {
  if (!project?.id) throw new Error('Projeto inválido.');
  const projectId = project.id;
  const report = {};

  for (const name of PROJECT_COLLECTIONS) {
    report[name] = await deleteMatching(db, collection(db, name), [where('projectId', '==', projectId)]);
  }

  // Invites: the rules only let the sender read them, so the query must say so.
  report.projectInvites = await deleteMatching(db, collection(db, 'projectInvites'), [
    where('projectId', '==', projectId),
    where('fromUid', '==', actorUid),
  ]);

  // Subscription items live under each member's own path.
  report.subscriptionItems = 0;
  for (const uid of getProjectMemberUids(project)) {
    report.subscriptionItems += await deleteMatching(db, collection(db, 'userSubscriptions', uid, 'items'), [
      where('projectId', '==', projectId),
    ]);
  }

  // Budget document id: '{projectOwnerUid}_{projectId}' (bound by the rules).
  const budgetBatch = writeBatch(db);
  budgetBatch.delete(doc(db, 'budgets', `${project.userId}_${projectId}`));
  await budgetBatch.commit();
  report.budgets = 1;

  return report;
};
