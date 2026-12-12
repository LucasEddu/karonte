import { db, auth } from '../config/firebase';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { logFirestoreRead, logFirestoreQuery } from '../utils/firestoreDebug.js';

const COLLECTION = 'creditCards';

/**
 * Busca todos os cartões de crédito associados ao usuário e projeto ativo.
 * @param {string} userId
 * @param {string|null} projectId
 */
export const getCreditCards = async (userId, projectId = null) => {
  try {
    logFirestoreQuery('getCreditCards', { userId, projectId });
    // Project cards belong to the project: every member reads them (the rules allow it),
    // not only the member who registered the card. Personal cards stay filtered by owner.
    const q = projectId
      ? query(collection(db, COLLECTION), where("projectId", "==", projectId))
      : query(
          collection(db, COLLECTION),
          where("userId", "==", userId),
          where("projectId", "==", 'geral')
        );
    const snap = await getDocs(q);
    const cards = snap.docs.map(item => ({ id: item.id, ...item.data() }));
    logFirestoreRead('getCreditCards', cards.length);
    return cards;
  } catch (err) {
    console.error('Error fetching credit cards:', err);
    return [];
  }
};

/**
 * Registra um novo cartão de crédito.
 * @param {object} cardData { name, limit, closingDay, dueDay }
 * @param {string|null} projectId
 */
export const addCreditCard = async (cardData, projectId = null) => {
  try {
    const user = auth.currentUser;
    if (!user) throw new Error("No authenticated user");
    
    const payload = {
      ...cardData,
      userId: user.uid,
      projectId: projectId || 'geral',
      createdAt: new Date().toISOString()
    };
    const ref = await addDoc(collection(db, COLLECTION), payload);
    return { id: ref.id, ...payload };
  } catch (err) {
    console.error('Error adding credit card:', err);
    throw err;
  }
};

/**
 * Exclui um cartão de crédito cadastrado.
 * @param {string} cardId
 */
export const deleteCreditCard = async (cardId) => {
  try {
    await deleteDoc(doc(db, COLLECTION, cardId));
  } catch (err) {
    console.error('Error deleting credit card:', err);
    throw err;
  }
};
