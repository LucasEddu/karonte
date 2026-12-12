import { db, auth } from '../config/firebase';
import { 
  collection, 
  addDoc, 
  doc, 
  updateDoc,
  query, 
  where, 
  getDocs,
  getDoc,
  arrayUnion,
  arrayRemove,
  deleteField,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import { DEFAULT_FAMILY_CONFIG } from '../constants/projectTypes.js';
import { stripUndefined } from '../utils/firestorePayload.js';
import { deleteProjectData } from './projectCascade.js';

const COLLECTION_NAME = 'projects';

// Roles: 'view' = só ver | 'add' = ver e incluir | 'manage' = ver, incluir e excluir
export const createProject = async (name, projectType = 'default') => {
  try {
    const user = auth.currentUser;
    if (!user) throw new Error("No authenticated user");

    const payload = {
      name,
      userId: user.uid,
      projectType: projectType || 'default',
      collaborators: [],
      collaboratorRoles: {},
      createdAt: new Date().toISOString(),
    };

    if (projectType === 'family') {
      payload.familyConfig = { ...DEFAULT_FAMILY_CONFIG };
    }

    const newDocRef = await addDoc(collection(db, COLLECTION_NAME), payload);
    
    return { id: newDocRef.id, ...payload };
  } catch (error) {
    console.error("Error creating project:", error);
    throw error;
  }
};

export const getUserProjects = async (userId) => {
  try {
    const [ownedSnap, sharedSnap] = await Promise.all([
      getDocs(query(collection(db, COLLECTION_NAME), where("userId", "==", userId))),
      getDocs(query(collection(db, COLLECTION_NAME), where("collaborators", "array-contains", userId)))
    ]);
    const owned = ownedSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const shared = sharedSnap.docs.map(d => ({ id: d.id, ...d.data(), isShared: true }));
    const byId = new Map();
    owned.forEach(p => byId.set(p.id, p));
    shared.forEach(p => { if (!byId.has(p.id)) byId.set(p.id, p); });
    return Array.from(byId.values());
  } catch (error) {
    console.error("Error fetching projects:", error);
    throw error;
  }
};

export const updateProject = async (id, data) => {
  try {
    const ref = doc(db, COLLECTION_NAME, id);
    await updateDoc(ref, stripUndefined({ ...data, updatedAt: new Date().toISOString() }));
  } catch (error) {
    console.error("Error updating project:", error);
    throw error;
  }
};

/**
 * Deletes the project's data (transactions, tasks, budget, cards, batches, invoices, activity,
 * scenarios, invites, subscriptions: see projectCascade.js) and then the project itself and, in
 * the same batch, reserves its ID so it can never be recreated. The project document is read
 * first: its member list tells which users' data must go too.
 */
export const deleteProject = async (id) => {
  try {
    const user = auth.currentUser;
    if (!user) throw new Error("No authenticated user");

    const snap = await getDoc(doc(db, COLLECTION_NAME, id));
    if (snap.exists()) await deleteProjectData(db, { ...snap.data(), id }, user.uid);

    const batch = writeBatch(db);
    batch.set(doc(db, 'deletedProjects', id), { deletedBy: user.uid, deletedAt: serverTimestamp() });
    batch.delete(doc(db, COLLECTION_NAME, id));
    await batch.commit();
  } catch (error) {
    console.error("Error deleting project:", error);
    throw error;
  }
};

// The removal time is required by the rules: it invalidates any invite sent before now.
const removalFields = (uid) => ({
  collaborators: arrayRemove(uid),
  [`collaboratorRoles.${uid}`]: deleteField(),
  [`collaboratorNames.${uid}`]: deleteField(),
  [`removedMembers.${uid}`]: serverTimestamp()
});

/** Removes one collaborator (owner only). */
export const removeCollaborator = async (projectId, uid) => {
  await updateProject(projectId, removalFields(uid));
};

/**
 * The signed-in member leaves a project (not for the owner). Takes no uid on purpose, and writes
 * nothing else (no updatedAt): the rules refuse any other change.
 */
export const leaveProject = async (projectId) => {
  const user = auth.currentUser;
  if (!user) throw new Error("No authenticated user");
  await updateDoc(doc(db, COLLECTION_NAME, projectId), removalFields(user.uid));
};

/**
 * Adds the invited user to a project inside a batch. The rules only accept this write
 * when the same batch also marks the matching invite as accepted (see inviteService).
 * No getDoc here: the invitee cannot read the project yet.
 */
export const addCollaboratorToBatch = (batch, projectId, uid, role, displayName = null) => {
  const safeName = (displayName || '').trim();
  batch.update(doc(db, COLLECTION_NAME, projectId), {
    collaborators: arrayUnion(uid),
    [`collaboratorRoles.${uid}`]: role,
    ...(safeName ? { [`collaboratorNames.${uid}`]: safeName } : {}),
    updatedAt: new Date().toISOString()
  });
};

export const getProjectRole = (project, uid) => {
  if (!project || !uid) return null;
  if (project.userId === uid) return 'owner';
  return (project.collaboratorRoles || {})[uid] || null;
};
