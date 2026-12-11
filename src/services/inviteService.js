import { db, auth } from '../config/firebase';
import {
  collection,
  doc,
  query,
  where,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp
} from 'firebase/firestore';
import { addCollaboratorToBatch } from './projectService';
import { hasVerifiedEmailToken } from './authService';

// The old 'invites' collection (random IDs) is closed by the rules.
const COLLECTION_NAME = 'projectInvites';

const VERIFY_EMAIL_MESSAGE = 'Confirme seu e-mail antes de responder convites.';

// The rules look the invite up by this ID when the invitee joins the project.
const buildInviteId = (projectId, email) => `${projectId}_${email}`;

/** Creates the invite, or re-sends it (back to 'pending') if one already exists. Owner only. */
export const createInvite = async (projectId, projectName, toEmail, role) => {
  try {
    const user = auth.currentUser;
    if (!user) throw new Error('No authenticated user');
    const email = (toEmail || '').trim().toLowerCase();
    if (!email) throw new Error('E-mail é obrigatório');
    if (email.includes('/')) throw new Error('E-mail inválido');

    const id = buildInviteId(projectId, email);
    await setDoc(doc(db, COLLECTION_NAME, id), {
      fromUid: user.uid,
      toEmail: email,
      projectId,
      projectName,
      role,
      status: 'pending',
      createdAt: new Date().toISOString(),
      // Server time: compared by the rules with the moment a member was removed.
      sentAt: serverTimestamp()
    });
    return { id };
  } catch (error) {
    console.error('Error creating invite:', error);
    if (error.code === 'permission-denied') {
      throw new Error('Apenas o dono do projeto pode enviar convites.');
    }
    throw error;
  }
};

export const getInvitesByEmail = async (email) => {
  try {
    // The rules only show invites to a verified e-mail.
    if (!email || !(await hasVerifiedEmailToken())) return [];
    const q = query(
      collection(db, COLLECTION_NAME),
      where('toEmail', '==', email.trim().toLowerCase())
    );
    const snap = await getDocs(q);
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return list.filter(i => i.status === 'pending');
  } catch (error) {
    console.error('Error fetching invites:', error);
    throw error;
  }
};

const loadOwnInvite = async (inviteId) => {
  const user = auth.currentUser;
  if (!user) throw new Error('No authenticated user');
  if (!(await hasVerifiedEmailToken(user))) throw new Error(VERIFY_EMAIL_MESSAGE);

  const ref = doc(db, COLLECTION_NAME, inviteId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Convite não encontrado');
  const invite = snap.data();
  if (invite.toEmail !== (user.email || '').toLowerCase()) throw new Error('Convite não é para este usuário');
  return { user, ref, invite };
};

export const acceptInvite = async (inviteId) => {
  try {
    const { user, ref, invite } = await loadOwnInvite(inviteId);
    if (invite.status !== 'pending') throw new Error('Convite já foi processado');

    // Joining and consuming the invite must happen together: the rules require both.
    const batch = writeBatch(db);
    const displayName = user.displayName || user.email || user.uid;
    addCollaboratorToBatch(batch, invite.projectId, user.uid, invite.role, displayName);
    batch.update(ref, { status: 'accepted', toUid: user.uid, respondedAt: new Date().toISOString() });
    await batch.commit();
    return { projectId: invite.projectId };
  } catch (error) {
    console.error('Error accepting invite:', error);
    if (error.code === 'permission-denied') {
      throw new Error('Não foi possível aceitar o convite. Peça ao dono do projeto para enviar um novo.');
    }
    throw error;
  }
};

export const rejectInvite = async (inviteId) => {
  try {
    const { user, ref, invite } = await loadOwnInvite(inviteId);
    if (invite.status !== 'pending') return;

    await updateDoc(ref, { status: 'rejected', toUid: user.uid, respondedAt: new Date().toISOString() });
  } catch (error) {
    console.error('Error rejecting invite:', error);
    throw error;
  }
};
