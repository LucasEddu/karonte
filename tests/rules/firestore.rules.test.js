import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  collection, query, where, orderBy, writeBatch, arrayUnion, arrayRemove,
  deleteField, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { deleteProjectData } from '../../src/services/projectCascade.js';

// All data below is fictitious.
const USERS = ['owner', 'adder', 'viewer', 'manager', 'removed', 'outsider', 'invitee', 'blocked'];
const NOW = '2026-01-01T12:00:00.000Z';
const P = 'projA';
const emailOf = (uid) => `${uid}@example.test`;
const INVITE_ID = `${P}_${emailOf('invitee')}`;

let env;

const as = (uid, token = {}) =>
  env.authenticatedContext(uid, { email: emailOf(uid), email_verified: true, ...token }).firestore();

const record = (userId, projectId = P) => ({
  userId, createdByUid: userId, projectId, date: NOW, importedAt: NOW, createdAt: NOW, amount: 10,
});

const invite = (over = {}) => ({
  fromUid: 'owner', toEmail: emailOf('invitee'), projectId: P, projectName: 'Casa',
  role: 'add', status: 'pending', createdAt: NOW, sentAt: serverTimestamp(), ...over,
});

// Same writes the app does (projectService).
const removeMember = (db, uid, projectId = P) =>
  updateDoc(doc(db, 'projects', projectId), {
    collaborators: arrayRemove(uid),
    [`collaboratorRoles.${uid}`]: deleteField(),
    [`collaboratorNames.${uid}`]: deleteField(),
    [`removedMembers.${uid}`]: serverTimestamp(),
  });

const deleteProjectBatch = (db, uid, projectId = P) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'deletedProjects', projectId), { deletedBy: uid, deletedAt: serverTimestamp() });
  batch.delete(doc(db, 'projects', projectId));
  return batch.commit();
};

const newProject = (userId, over = {}) => ({
  name: 'Novo', userId, projectType: 'default', collaborators: [], collaboratorRoles: {}, createdAt: NOW, ...over,
});

const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-karonte',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    for (const uid of USERS) {
      await setDoc(doc(db, 'users', uid), {
        uid, email: emailOf(uid), role: 'user', active: uid !== 'blocked',
      });
    }
    await setDoc(doc(db, 'projects', P), {
      name: 'Casa',
      userId: 'owner',
      collaborators: ['adder', 'viewer', 'manager'],
      collaboratorRoles: { adder: 'add', viewer: 'view', manager: 'manage' },
    });
    await setDoc(doc(db, 'transactions', 'txAdder'), record('adder'));
    await setDoc(doc(db, 'transactions', 'txRemoved'), record('removed'));
    await setDoc(doc(db, 'transactions', 'txViewer'), record('viewer'));
    await setDoc(doc(db, 'transactions', 'txOwnPersonal'), record('outsider', null));
    await setDoc(doc(db, 'transactions', 'txLegacyGeral'), record('outsider', 'geral'));
  });
});

const join = (uid, { role = 'add', consume = true, extra = {}, token } = {}) => {
  const db = as(uid, token);
  const batch = writeBatch(db);
  batch.update(doc(db, 'projects', P), {
    collaborators: arrayUnion(uid),
    [`collaboratorRoles.${uid}`]: role,
    [`collaboratorNames.${uid}`]: 'Nome',
    updatedAt: NOW,
    ...extra,
  });
  if (consume) {
    batch.update(doc(db, 'projectInvites', `${P}_${emailOf(uid)}`), {
      status: 'accepted', toUid: uid, respondedAt: NOW,
    });
  }
  return batch.commit();
};

describe('convites', () => {
  it('dono cria e reenvia convite', async () => {
    const ref = doc(as('owner'), 'projectInvites', INVITE_ID);
    await assertSucceeds(setDoc(ref, invite()));
    await assertSucceeds(setDoc(ref, invite({ role: 'view' })));
  });

  it('quem não é dono não cria convite (nem colaborador com manage)', async () => {
    for (const uid of ['manager', 'outsider']) {
      await assertFails(setDoc(doc(as(uid), 'projectInvites', INVITE_ID), invite({ fromUid: uid })));
    }
  });

  it('recusa ID fora do padrão, papel inválido e campos extras', async () => {
    const db = as('owner');
    await assertFails(setDoc(doc(db, 'projectInvites', 'qualquer'), invite()));
    await assertFails(setDoc(doc(db, 'projectInvites', INVITE_ID), invite({ role: 'owner' })));
    await assertFails(setDoc(doc(db, 'projectInvites', INVITE_ID), invite({ toUid: 'outsider' })));
    await assertFails(setDoc(doc(db, 'projectInvites', INVITE_ID), invite({ status: 'accepted' })));
  });

  it('destinatário verificado lista os próprios convites', async () => {
    await seed((db) => setDoc(doc(db, 'projectInvites', INVITE_ID), invite()));
    const q = query(collection(as('invitee'), 'projectInvites'), where('toEmail', '==', emailOf('invitee')));
    await assertSucceeds(getDocs(q));
  });

  it('e-mail não verificado e terceiros não leem o convite', async () => {
    await seed((db) => setDoc(doc(db, 'projectInvites', INVITE_ID), invite()));
    await assertFails(getDoc(doc(as('invitee', { email_verified: false }), 'projectInvites', INVITE_ID)));
    await assertFails(getDoc(doc(as('outsider'), 'projectInvites', INVITE_ID)));
  });

  it('destinatário recusa, mas não altera papel nem projeto', async () => {
    await seed((db) => setDoc(doc(db, 'projectInvites', INVITE_ID), invite()));
    const ref = doc(as('invitee'), 'projectInvites', INVITE_ID);
    await assertFails(updateDoc(ref, { role: 'manage' }));
    await assertFails(updateDoc(ref, { status: 'accepted', toUid: 'invitee', role: 'manage' }));
    await assertFails(updateDoc(ref, { status: 'rejected', toUid: 'invitee', projectId: 'outro' }));
    await assertSucceeds(updateDoc(ref, { status: 'rejected', toUid: 'invitee', respondedAt: NOW }));
    await assertFails(updateDoc(ref, { status: 'accepted', toUid: 'invitee', respondedAt: NOW }));
  });

  it('coleção antiga "invites" está fechada', async () => {
    await assertFails(setDoc(doc(as('owner'), 'invites', 'x'), invite()));
  });
});

describe('entrar em projeto', () => {
  beforeEach(() => seed((db) => setDoc(doc(db, 'projectInvites', INVITE_ID), invite())));

  it('convidado entra com o papel do convite', async () => {
    await assertSucceeds(join('invitee'));
    await assertSucceeds(getDoc(doc(as('invitee'), 'projects', P)));
  });

  it('funciona em projeto antigo sem mapas de colaboradores', async () => {
    await seed((db) => setDoc(doc(db, 'projects', P), { name: 'Antigo', userId: 'owner' }));
    await assertSucceeds(join('invitee'));
  });

  it('sem convite não entra', async () => {
    await assertFails(join('outsider', { consume: false }));
  });

  it('não escolhe outro papel', async () => {
    await assertFails(join('invitee', { role: 'manage' }));
  });

  it('não entra sem consumir o convite', async () => {
    await assertFails(join('invitee', { consume: false }));
  });

  it('não entra com e-mail não verificado', async () => {
    await assertFails(join('invitee', { token: { email_verified: false } }));
  });

  it('não altera outros campos nem outros membros ao entrar', async () => {
    await assertFails(join('invitee', { extra: { name: 'Meu agora' } }));
    await assertFails(join('invitee', { extra: { userId: 'invitee' } }));
    await assertFails(join('invitee', { extra: { 'collaboratorRoles.viewer': 'manage' } }));
    await assertFails(join('invitee', { extra: { 'collaboratorNames.viewer': 'x' } }));
  });

  it('não acrescenta um segundo uid', async () => {
    await assertFails(join('invitee', { extra: { collaborators: ['adder', 'viewer', 'manager', 'invitee', 'outsider'] } }));
  });

  it('convite usado não permite voltar depois de removido', async () => {
    await assertSucceeds(join('invitee'));
    await assertSucceeds(removeMember(as('owner'), 'invitee'));
    await assertFails(join('invitee'));
  });

  it('convite do projeto A não serve para entrar no projeto B', async () => {
    await seed((db) => setDoc(doc(db, 'projects', 'projB'), { name: 'B', userId: 'owner', collaborators: [] }));
    const db = as('invitee');
    const batch = writeBatch(db);
    batch.update(doc(db, 'projects', 'projB'), {
      collaborators: arrayUnion('invitee'), 'collaboratorRoles.invitee': 'add', updatedAt: NOW,
    });
    batch.update(doc(db, 'projectInvites', INVITE_ID), { status: 'accepted', toUid: 'invitee', respondedAt: NOW });
    await assertFails(batch.commit());
  });

  it('convite copiado para o ID do projeto B também não serve', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'projects', 'projB'), { name: 'B', userId: 'owner', collaborators: [] });
      await setDoc(doc(db, 'projectInvites', `projB_${emailOf('invitee')}`), invite());
    });
    const db = as('invitee');
    const batch = writeBatch(db);
    batch.update(doc(db, 'projects', 'projB'), {
      collaborators: arrayUnion('invitee'), 'collaboratorRoles.invitee': 'add', updatedAt: NOW,
    });
    batch.update(doc(db, 'projectInvites', `projB_${emailOf('invitee')}`), { status: 'accepted', toUid: 'invitee', respondedAt: NOW });
    await assertFails(batch.commit());
  });

  it('convite forjado por quem não é dono não vale', async () => {
    await seed((db) => setDoc(doc(db, 'projectInvites', INVITE_ID), invite({ fromUid: 'outsider' })));
    await assertFails(join('invitee'));
  });
});

describe('projetos', () => {
  it('consultas do app: próprios e compartilhados', async () => {
    await assertSucceeds(getDocs(query(collection(as('owner'), 'projects'), where('userId', '==', 'owner'))));
    await assertSucceeds(getDocs(query(collection(as('viewer'), 'projects'), where('collaborators', 'array-contains', 'viewer'))));
  });

  it('dono cria, renomeia, muda papel, remove colaborador e exclui', async () => {
    const db = as('owner');
    await assertSucceeds(addDoc(collection(db, 'projects'), newProject('owner')));
    await assertSucceeds(addDoc(collection(db, 'projects'), newProject('owner', { projectType: 'family', familyConfig: {} })));
    await assertSucceeds(updateDoc(doc(db, 'projects', P), { name: 'Outro nome' }));
    await assertSucceeds(updateDoc(doc(db, 'projects', P), { collaboratorRoles: { adder: 'view', viewer: 'view', manager: 'manage' } }));
    await assertSucceeds(removeMember(db, 'viewer'));
    await assertSucceeds(removeMember(db, 'adder'));
    await assertSucceeds(deleteProjectBatch(db, 'owner'));
  });

  it('dono não transfere userId; colaborador e estranho não editam', async () => {
    await assertFails(updateDoc(doc(as('owner'), 'projects', P), { userId: 'outsider' }));
    await assertFails(updateDoc(doc(as('manager'), 'projects', P), { name: 'x' }));
    await assertFails(updateDoc(doc(as('outsider'), 'projects', P), { collaborators: arrayUnion('outsider') }));
    await assertFails(deleteProjectBatch(as('manager'), 'manager'));
  });
});

describe('transações', () => {
  it('consultas do app por projeto e pessoais', async () => {
    await assertSucceeds(getDocs(query(collection(as('viewer'), 'transactions'), where('projectId', '==', P), orderBy('date', 'desc'))));
    await assertSucceeds(getDocs(query(collection(as('outsider'), 'transactions'), where('userId', '==', 'outsider'), orderBy('date', 'desc'))));
    await assertFails(getDocs(query(collection(as('outsider'), 'transactions'), where('projectId', '==', P))));
  });

  it('quem pode incluir cria e edita; view não', async () => {
    await assertSucceeds(addDoc(collection(as('adder'), 'transactions'), record('adder')));
    await assertSucceeds(updateDoc(doc(as('adder'), 'transactions', 'txAdder'), { amount: 20, updatedByUid: 'adder' }));
    await assertSucceeds(updateDoc(doc(as('owner'), 'transactions', 'txAdder'), { amount: 30 }));
    await assertFails(addDoc(collection(as('viewer'), 'transactions'), record('viewer')));
    await assertFails(updateDoc(doc(as('viewer'), 'transactions', 'txViewer'), { amount: 20 }));
    await assertFails(deleteDoc(doc(as('viewer'), 'transactions', 'txViewer')));
  });

  it('autor removido do projeto não edita nem apaga', async () => {
    await assertFails(updateDoc(doc(as('removed'), 'transactions', 'txRemoved'), { amount: 99 }));
    await assertFails(deleteDoc(doc(as('removed'), 'transactions', 'txRemoved')));
  });

  it('userId e projectId são imutáveis', async () => {
    await assertFails(updateDoc(doc(as('adder'), 'transactions', 'txAdder'), { userId: 'outsider' }));
    await assertFails(updateDoc(doc(as('adder'), 'transactions', 'txAdder'), { projectId: null }));
    await assertFails(updateDoc(doc(as('outsider'), 'transactions', 'txOwnPersonal'), { projectId: P }));
    await assertFails(updateDoc(doc(as('outsider'), 'transactions', 'txOwnPersonal'), { userId: 'owner' }));
  });

  it('lançamentos pessoais (inclusive "geral" antigo) seguem editáveis pelo autor', async () => {
    await assertSucceeds(updateDoc(doc(as('outsider'), 'transactions', 'txOwnPersonal'), { amount: 1 }));
    await assertSucceeds(updateDoc(doc(as('outsider'), 'transactions', 'txLegacyGeral'), { amount: 1 }));
    await assertSucceeds(deleteDoc(doc(as('outsider'), 'transactions', 'txLegacyGeral')));
    await assertFails(deleteDoc(doc(as('owner'), 'transactions', 'txOwnPersonal')));
  });

  it('manage apaga registro de outro; add não', async () => {
    await assertFails(deleteDoc(doc(as('adder'), 'transactions', 'txViewer')));
    await assertSucceeds(deleteDoc(doc(as('manager'), 'transactions', 'txViewer')));
  });

  it('usuário bloqueado não acessa', async () => {
    await assertFails(addDoc(collection(as('blocked'), 'transactions'), record('blocked', null)));
  });
});

describe('orçamentos', () => {
  const budget = (ownerId, projectId) => ({ schemaVersion: 2, limits: {}, limitsByName: {}, ownerId, projectId });

  it('pessoal: lê (mesmo inexistente) e grava', async () => {
    const ref = doc(as('outsider'), 'budgets', 'outsider');
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(setDoc(ref, budget('outsider', null)));
    await assertSucceeds(setDoc(ref, budget('outsider', null)));
  });

  it('projeto: dono e manage gravam; add e view só leem', async () => {
    const id = `owner_${P}`;
    for (const uid of ['adder', 'viewer']) {
      await assertFails(setDoc(doc(as(uid), 'budgets', id), budget('owner', P))); // create
    }
    for (const uid of ['owner', 'manager']) {
      await assertSucceeds(setDoc(doc(as(uid), 'budgets', id), budget('owner', P)));
    }
    for (const uid of ['adder', 'viewer']) {
      await assertSucceeds(getDoc(doc(as(uid), 'budgets', id)));
      await assertFails(setDoc(doc(as(uid), 'budgets', id), budget('owner', P)));
      await assertFails(updateDoc(doc(as(uid), 'budgets', id), { limits: { x: 1 } }));
      await assertFails(deleteDoc(doc(as(uid), 'budgets', id)));
    }
    await assertFails(getDoc(doc(as('outsider'), 'budgets', id)));
    await assertSucceeds(deleteDoc(doc(as('manager'), 'budgets', id)));
  });

  it('migra orçamento antigo sem ownerId/projectId', async () => {
    await seed((db) => setDoc(doc(db, 'budgets', `owner_${P}`), { Moradia: 100 }));
    await assertSucceeds(setDoc(doc(as('owner'), 'budgets', `owner_${P}`), budget('owner', P)));
  });

  it('não grava no ID de outro nem troca o projeto', async () => {
    await assertFails(setDoc(doc(as('outsider'), 'budgets', 'owner'), budget('owner', null)));
    await assertFails(setDoc(doc(as('outsider'), 'budgets', `outsider_${P}`), budget('outsider', P)));
    await assertFails(setDoc(doc(as('manager'), 'budgets', `owner_${P}`), budget('owner', null)));
    await assertFails(setDoc(doc(as('manager'), 'budgets', `owner_${P}`), budget('manager', P)));
  });
});

describe('atividades e notificações', () => {
  const log = (actorUid, projectId = P, userId = 'owner') => ({ actorUid, userId, projectId, createdAt: NOW });

  it('quem escreve no projeto registra atividade; view e estranho não', async () => {
    await assertSucceeds(addDoc(collection(as('adder'), 'activityLogs'), log('adder')));
    await assertSucceeds(addDoc(collection(as('outsider'), 'activityLogs'), log('outsider', null, 'outsider')));
    await assertFails(addDoc(collection(as('viewer'), 'activityLogs'), log('viewer')));
    await assertFails(addDoc(collection(as('outsider'), 'activityLogs'), log('outsider')));
    await assertSucceeds(getDocs(query(collection(as('viewer'), 'activityLogs'), where('projectId', '==', P))));
  });

  it('ninguém cria notificação; destinatário lê e marca como lida', async () => {
    await assertFails(addDoc(collection(as('owner'), 'notifications'), { userId: 'outsider', read: false }));
    await assertFails(addDoc(collection(as('owner'), 'notifications'), { userId: 'owner', read: false }));
    await seed((db) => setDoc(doc(db, 'notifications', 'n1'), { userId: 'outsider', read: false }));
    const db = as('outsider');
    await assertSucceeds(getDocs(query(collection(db, 'notifications'), where('userId', '==', 'outsider'))));
    await assertSucceeds(updateDoc(doc(db, 'notifications', 'n1'), { read: true }));
    await assertFails(updateDoc(doc(db, 'notifications', 'n1'), { userId: 'owner' }));
  });
});

describe('tarefas, importações e notas', () => {
  beforeEach(() => seed(async (db) => {
    for (const name of ['tasks', 'importBatches', 'purchaseInvoices']) {
      await setDoc(doc(db, name, 'ofManager'), record('manager'));
      await setDoc(doc(db, name, 'ofRemoved'), record('removed'));
    }
  }));

  it('consultas por projeto continuam para qualquer membro', async () => {
    for (const name of ['tasks', 'importBatches', 'purchaseInvoices']) {
      await assertSucceeds(getDocs(query(collection(as('viewer'), name), where('projectId', '==', P))));
    }
  });

  it('autor ativo edita; removido não; escopo não muda', async () => {
    for (const name of ['tasks', 'importBatches', 'purchaseInvoices']) {
      await assertSucceeds(updateDoc(doc(as('manager'), name, 'ofManager'), { status: 'x' }));
      await assertFails(updateDoc(doc(as('manager'), name, 'ofManager'), { projectId: null }));
      await assertFails(updateDoc(doc(as('manager'), name, 'ofManager'), { userId: 'owner' }));
      await assertFails(updateDoc(doc(as('removed'), name, 'ofRemoved'), { status: 'x' }));
    }
    await assertFails(deleteDoc(doc(as('removed'), 'tasks', 'ofRemoved')));
    await assertFails(deleteDoc(doc(as('removed'), 'purchaseInvoices', 'ofRemoved')));
  });

  it('criação exige poder incluir no projeto', async () => {
    for (const name of ['tasks', 'importBatches', 'purchaseInvoices']) {
      await assertSucceeds(setDoc(doc(as('adder'), name, 'new'), record('adder')));
      await assertFails(setDoc(doc(as('viewer'), name, 'new2'), record('viewer')));
      await assertFails(setDoc(doc(as('outsider'), name, 'new3'), record('outsider')));
    }
  });
});

describe('simulações, cartões, assinaturas, insights e categorias', () => {
  it('simulação exige associação ao projeto', async () => {
    await assertSucceeds(addDoc(collection(as('viewer'), 'savingsScenarios'), record('viewer')));
    await assertSucceeds(addDoc(collection(as('outsider'), 'savingsScenarios'), record('outsider', null)));
    await assertFails(addDoc(collection(as('outsider'), 'savingsScenarios'), record('outsider')));
  });

  it('cartões: pessoal ("geral") e de projeto (dono e manage)', async () => {
    await assertSucceeds(setDoc(doc(as('outsider'), 'creditCards', 'c1'), record('outsider', 'geral')));
    await assertSucceeds(getDocs(query(collection(as('outsider'), 'creditCards'), where('userId', '==', 'outsider'), where('projectId', '==', 'geral'))));
    await assertFails(updateDoc(doc(as('outsider'), 'creditCards', 'c1'), { projectId: P }));
    await assertSucceeds(deleteDoc(doc(as('outsider'), 'creditCards', 'c1')));
    await assertSucceeds(setDoc(doc(as('owner'), 'creditCards', 'c2'), record('owner')));
    await assertSucceeds(setDoc(doc(as('manager'), 'creditCards', 'c3'), record('manager')));
    await assertSucceeds(updateDoc(doc(as('manager'), 'creditCards', 'c2'), { amount: 20 }));
    await assertSucceeds(deleteDoc(doc(as('manager'), 'creditCards', 'c2')));
    await assertSucceeds(deleteDoc(doc(as('owner'), 'creditCards', 'c3')));
  });

  it('cartões: add e view não gravam no projeto, nem o cartão que criaram antes', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'creditCards', 'ofOwner'), record('owner'));
      await setDoc(doc(db, 'creditCards', 'ofAdder'), record('adder'));
      await setDoc(doc(db, 'creditCards', 'ofViewer'), record('viewer'));
    });
    for (const [uid, own] of [['adder', 'ofAdder'], ['viewer', 'ofViewer']]) {
      const db = as(uid);
      await assertFails(setDoc(doc(db, 'creditCards', `new_${uid}`), record(uid)));
      for (const id of ['ofOwner', own]) {
        await assertFails(updateDoc(doc(db, 'creditCards', id), { amount: 1 }));
        await assertFails(deleteDoc(doc(db, 'creditCards', id)));
      }
    }
    await assertFails(setDoc(doc(as('outsider'), 'creditCards', 'new_out'), record('outsider')));
  });

  it('assinaturas: documento pai e itens próprios', async () => {
    const db = as('outsider');
    await assertSucceeds(setDoc(doc(db, 'userSubscriptions', 'outsider'), { userId: 'outsider', updatedAt: NOW }, { merge: true }));
    await assertSucceeds(addDoc(collection(db, 'userSubscriptions', 'outsider', 'items'), { userId: 'outsider', projectId: null, updatedAt: NOW }));
    await assertSucceeds(getDocs(query(collection(db, 'userSubscriptions', 'outsider', 'items'), orderBy('updatedAt', 'desc'))));
    await assertFails(addDoc(collection(db, 'userSubscriptions', 'outsider', 'items'), { userId: 'outsider', projectId: P, updatedAt: NOW }));
  });

  it('insights e categorias só do próprio usuário', async () => {
    const db = as('outsider');
    const insight = { userId: 'outsider', projectId: null, text: 'a' };
    await assertSucceeds(getDoc(doc(db, 'insights', 'outsider_geral_1_2026')));
    await assertSucceeds(setDoc(doc(db, 'insights', 'outsider_geral_1_2026'), insight));
    await assertSucceeds(setDoc(doc(db, 'insights', 'outsider_geral_1_2026'), insight));
    await assertFails(setDoc(doc(db, 'insights', 'outsider_geral_1_2026'), { ...insight, userId: 'owner' }));
    await assertSucceeds(setDoc(doc(db, 'userCategories', 'outsider'), { schemaVersion: 2 }));
    await assertFails(setDoc(doc(db, 'userCategories', 'owner'), { schemaVersion: 2 }));
  });
});

describe('usuários', () => {
  it('cadastro cria perfil "user"; não cria admin', async () => {
    const profile = { uid: 'novo', email: emailOf('novo'), active: true };
    await assertFails(setDoc(doc(as('novo'), 'users', 'novo'), { ...profile, role: 'admin' }));
    await assertSucceeds(setDoc(doc(as('novo', { email_verified: false }), 'users', 'novo'), { ...profile, role: 'user' }));
  });
});

describe('achado 1: "geral" não é um projeto', () => {
  const COLLECTIONS = ['transactions', 'tasks', 'importBatches', 'purchaseInvoices', 'savingsScenarios', 'activityLogs'];

  it('ninguém cria projects/geral', async () => {
    await assertFails(setDoc(doc(as('outsider'), 'projects', 'geral'), newProject('outsider')));
  });

  it('um projects/geral já existente não dá acesso aos dados "geral" dos outros', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'projects', 'geral'), { name: 'x', userId: 'outsider', collaborators: ['viewer'] });
      for (const name of COLLECTIONS) {
        await setDoc(doc(db, name, 'victim'), record('adder', 'geral'));
      }
      await setDoc(doc(db, 'budgets', 'adder_geral'), { ownerId: 'adder', projectId: 'geral' });
    });
    for (const uid of ['outsider', 'viewer']) {
      const db = as(uid);
      for (const name of COLLECTIONS) {
        await assertFails(getDoc(doc(db, name, 'victim')));
        await assertFails(getDocs(query(collection(db, name), where('projectId', '==', 'geral'))));
      }
      await assertFails(getDoc(doc(db, 'budgets', 'adder_geral')));
      await assertFails(updateDoc(doc(db, 'transactions', 'victim'), { amount: 0 }));
      await assertFails(deleteDoc(doc(db, 'transactions', 'victim')));
      await assertFails(addDoc(collection(db, 'activityLogs'), { actorUid: uid, userId: 'adder', projectId: 'geral' }));
    }
  });
});

describe('achado 2: ID de projeto excluído não volta', () => {
  it('excluir exige o marcador no mesmo batch', async () => {
    await assertFails(deleteDoc(doc(as('owner'), 'projects', P)));
  });

  it('depois de excluído, ninguém recria o ID (nem o antigo dono)', async () => {
    await assertSucceeds(deleteProjectBatch(as('owner'), 'owner'));
    await assertFails(setDoc(doc(as('outsider'), 'projects', P), newProject('outsider')));
    await assertFails(setDoc(doc(as('owner'), 'projects', P), newProject('owner')));
    await assertFails(getDocs(query(collection(as('outsider'), 'transactions'), where('projectId', '==', P))));
  });

  it('marcador não pode ser criado sozinho, por estranho, alterado ou apagado', async () => {
    const marker = (uid) => ({ deletedBy: uid, deletedAt: serverTimestamp() });
    await assertFails(setDoc(doc(as('owner'), 'deletedProjects', P), marker('owner')));
    await assertFails(setDoc(doc(as('outsider'), 'deletedProjects', 'futuro'), marker('outsider')));
    await assertFails(deleteProjectBatch(as('outsider'), 'outsider'));
    await assertSucceeds(deleteProjectBatch(as('owner'), 'owner'));
    await assertFails(setDoc(doc(as('owner'), 'deletedProjects', P), marker('owner')));
    await assertFails(deleteDoc(doc(as('owner'), 'deletedProjects', P)));
  });
});

describe('achado 3: convite pendente não sobrevive à remoção', () => {
  const resend = () => setDoc(doc(as('owner'), 'projectInvites', INVITE_ID), invite());

  it('convite pendente anterior à remoção não vale; um novo vale', async () => {
    await assertSucceeds(resend());
    await assertSucceeds(join('invitee'));
    await assertSucceeds(resend()); // pending again while still a member
    await assertSucceeds(removeMember(as('owner'), 'invitee'));
    await assertFails(join('invitee'));
    await assertSucceeds(resend());
    await assertSucceeds(join('invitee'));
  });

  it('remover sem registrar a data da remoção é recusado', async () => {
    const ref = doc(as('owner'), 'projects', P);
    await assertFails(updateDoc(ref, { collaborators: arrayRemove('viewer') }));
    await assertFails(updateDoc(ref, { collaborators: arrayRemove('viewer'), 'removedMembers.viewer': Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(ref, { collaborators: [], 'removedMembers.viewer': serverTimestamp() }));
  });

  it('o registro de remoção não pode ser apagado nem retrocedido', async () => {
    await assertSucceeds(removeMember(as('owner'), 'viewer'));
    const ref = doc(as('owner'), 'projects', P);
    await assertFails(updateDoc(ref, { removedMembers: deleteField() }));
    await assertFails(updateDoc(ref, { 'removedMembers.viewer': Timestamp.fromMillis(0) }));
    await assertSucceeds(updateDoc(ref, { name: 'ok' }));
  });

  it('a data do convite é a do servidor', async () => {
    const ref = doc(as('owner'), 'projectInvites', INVITE_ID);
    await assertFails(setDoc(ref, invite({ sentAt: Timestamp.fromMillis(Date.now() + 86400000) })));
    const withoutDate = invite();
    delete withoutDate.sentAt;
    await assertFails(setDoc(ref, withoutDate));
  });
});

describe('achado 4: criação de projeto', () => {
  it('recusa membros ou papéis já preenchidos', async () => {
    const db = as('outsider');
    for (const over of [
      { collaborators: ['adder'] },
      { collaboratorRoles: { adder: 'manage' } },
      { collaboratorNames: { adder: 'x' } },
      { removedMembers: { adder: serverTimestamp() } },
    ]) {
      await assertFails(addDoc(collection(db, 'projects'), newProject('outsider', over)));
    }
  });

  it('recusa "_" no ID', async () => {
    await assertFails(setDoc(doc(as('outsider'), 'projects', 'projA_x'), newProject('outsider')));
  });
});

describe('achado 5: orçamento de projeto ainda não salvo', () => {
  it('qualquer membro lê o documento inexistente sem erro', async () => {
    for (const uid of ['owner', 'adder', 'viewer', 'manager']) {
      await assertSucceeds(getDoc(doc(as(uid), 'budgets', `owner_${P}`)));
    }
  });

  it('quem não é membro não lê; ID com dono errado também não', async () => {
    await assertFails(getDoc(doc(as('outsider'), 'budgets', `owner_${P}`)));
    await assertFails(getDoc(doc(as('viewer'), 'budgets', `outsider_${P}`)));
    await assertFails(getDoc(doc(as('viewer'), 'budgets', 'owner')));
  });

  it('membro lê orçamento antigo sem projectId', async () => {
    await seed((db) => setDoc(doc(db, 'budgets', `owner_${P}`), { Moradia: 100 }));
    await assertSucceeds(getDoc(doc(as('viewer'), 'budgets', `owner_${P}`)));
  });
});

describe('sem login', () => {
  it('não lê nem grava nada', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'users', 'owner')));
    await assertFails(getDoc(doc(db, 'projects', P)));
    await assertFails(getDoc(doc(db, 'transactions', 'txAdder')));
    await assertFails(getDoc(doc(db, 'budgets', `owner_${P}`)));
    await assertFails(getDocs(query(collection(db, 'transactions'), where('userId', '==', 'outsider'))));
    await assertFails(getDocs(query(collection(db, 'projectInvites'), where('toEmail', '==', emailOf('invitee')))));
    await assertFails(addDoc(collection(db, 'transactions'), record('outsider', null)));
    await assertFails(setDoc(doc(db, 'projects', 'novo'), newProject('outsider')));
    await assertFails(setDoc(doc(db, 'users', 'x'), { role: 'user', active: true }));
  });
});

describe('estranho x dados pessoais de outro', () => {
  const COLLECTIONS = ['transactions', 'creditCards', 'importBatches', 'purchaseInvoices', 'savingsScenarios', 'activityLogs', 'notifications'];

  beforeEach(() => seed(async (db) => {
    for (const name of COLLECTIONS) {
      await setDoc(doc(db, name, 'private'), record('adder', null));
    }
    await setDoc(doc(db, 'budgets', 'adder'), { ownerId: 'adder', projectId: null });
    await setDoc(doc(db, 'userCategories', 'adder'), { schemaVersion: 2 });
    await setDoc(doc(db, 'userSubscriptions', 'adder', 'items', 'i1'), { userId: 'adder', projectId: null });
  }));

  it('não lê por getDoc', async () => {
    const db = as('outsider');
    for (const name of COLLECTIONS) {
      await assertFails(getDoc(doc(db, name, 'private')));
    }
    await assertFails(getDoc(doc(db, 'users', 'adder')));
    await assertFails(getDoc(doc(db, 'budgets', 'adder')));
    await assertFails(getDoc(doc(db, 'userCategories', 'adder')));
    await assertFails(getDoc(doc(db, 'userSubscriptions', 'adder', 'items', 'i1')));
  });

  it('não lê por consulta por userId', async () => {
    const db = as('outsider');
    for (const name of COLLECTIONS) {
      await assertFails(getDocs(query(collection(db, name), where('userId', '==', 'adder'))));
    }
    await assertFails(getDocs(collection(db, 'userSubscriptions', 'adder', 'items')));
    await assertFails(getDocs(collection(db, 'users')));
  });
});

describe('o próprio usuário não muda role nem active', () => {
  it('recusa virar admin ou se desbloquear; permite trocar o nome', async () => {
    await assertFails(updateDoc(doc(as('outsider'), 'users', 'outsider'), { role: 'admin' }));
    await assertFails(updateDoc(doc(as('outsider'), 'users', 'outsider'), { active: false }));
    await assertFails(updateDoc(doc(as('blocked'), 'users', 'blocked'), { active: true }));
    await assertFails(setDoc(doc(as('outsider'), 'users', 'outsider'), { role: 'admin', active: true }));
    await assertSucceeds(updateDoc(doc(as('outsider'), 'users', 'outsider'), { username: 'novo' }));
  });
});

describe('módulos do Atrio (mesmo projeto Firebase)', () => {
  const path = ['users', 'outsider', 'modules', 'fitness', 'sessions', 's1'];

  it('dono grava e lê o próprio módulo', async () => {
    await assertSucceeds(setDoc(doc(as('outsider'), ...path), { km: 1 }));
    await assertSucceeds(getDoc(doc(as('outsider'), ...path)));
  });

  it('outro usuário, bloqueado e módulo desconhecido são recusados', async () => {
    await assertFails(getDoc(doc(as('owner'), ...path)));
    await assertFails(setDoc(doc(as('owner'), ...path), { km: 1 }));
    await assertFails(setDoc(doc(as('blocked'), 'users', 'blocked', 'modules', 'fitness', 'sessions', 's1'), { km: 1 }));
    await assertFails(setDoc(doc(as('outsider'), 'users', 'outsider', 'modules', 'outro', 'x', 'y'), { a: 1 }));
  });
});

describe('fase 2: excluir projeto apaga os dados do projeto', () => {
  const COLLS = ['transactions', 'tasks', 'creditCards', 'importBatches', 'purchaseInvoices', 'activityLogs', 'savingsScenarios'];

  beforeEach(() => seed(async (db) => {
    for (const name of COLLS) {
      await setDoc(doc(db, name, 'byAdder'), record('adder'));
      await setDoc(doc(db, name, 'byRemoved'), record('removed'));
      await setDoc(doc(db, name, 'byOwner'), record('owner'));
      await setDoc(doc(db, name, 'personalOfOutsider'), record('outsider', null));
    }
    await setDoc(doc(db, 'projectInvites', `${P}_a@example.test`), invite({ toEmail: 'a@example.test' }));
    await setDoc(doc(db, 'userSubscriptions', 'adder', 'items', 's1'), { userId: 'adder', projectId: P });
    await setDoc(doc(db, 'userSubscriptions', 'removed', 'items', 's2'), { userId: 'removed', projectId: P });
    await setDoc(doc(db, 'userSubscriptions', 'adder', 'items', 's3'), { userId: 'adder', projectId: null });
    await setDoc(doc(db, 'budgets', `owner_${P}`), { ownerId: 'owner', projectId: P });
  }));

  const countInProject = async (name) => {
    let size = -1;
    await env.withSecurityRulesDisabled(async (ctx) => {
      size = (await getDocs(query(collection(ctx.firestore(), name), where('projectId', '==', P)))).size;
    });
    return size;
  };

  it('o dono apaga tudo do projeto (inclusive o que outros membros gravaram), depois o projeto', async () => {
    const owner = as('owner');
    const project = { id: P, userId: 'owner', collaborators: ['adder', 'viewer', 'manager'], removedMembers: { removed: 'x' }, collaboratorRoles: { adder: 'add' } };
    await deleteProjectData(owner, project, 'owner');

    for (const name of COLLS) {
      if (name !== 'transactions') expect(await countInProject(name), name).toBe(0);
    }
    expect(await countInProject('transactions')).toBe(0);
    await assertSucceeds(deleteProjectBatch(owner, 'owner'));

    // nada de fora foi tocado
    await seed(async (db) => {
      for (const name of COLLS) {
        expect((await getDoc(doc(db, name, 'personalOfOutsider'))).exists(), name).toBe(true);
      }
      expect((await getDoc(doc(db, 'userSubscriptions', 'adder', 'items', 's3'))).exists()).toBe(true);
      expect((await getDoc(doc(db, 'budgets', `owner_${P}`))).exists()).toBe(false);
      expect((await getDoc(doc(db, 'projectInvites', `${P}_a@example.test`))).exists()).toBe(false);
      expect((await getDoc(doc(db, 'userSubscriptions', 'removed', 'items', 's2'))).exists()).toBe(false);
    });
  });

  it('quem não é dono não apaga lotes, atividades, notas nem assinaturas de outros', async () => {
    for (const uid of ['manager', 'adder', 'viewer', 'outsider']) {
      await assertFails(deleteDoc(doc(as(uid), 'importBatches', 'byOwner')));
      await assertFails(deleteDoc(doc(as(uid), 'activityLogs', 'byOwner')));
      await assertFails(deleteDoc(doc(as(uid), 'purchaseInvoices', 'byOwner')));
      await assertFails(deleteDoc(doc(as(uid), 'savingsScenarios', 'byOwner')));
      if (uid !== 'adder') await assertFails(deleteDoc(doc(as(uid), 'userSubscriptions', 'adder', 'items', 's1')));
    }
  });

  it('o dono não apaga lotes e atividades pessoais de outra pessoa', async () => {
    await assertFails(deleteDoc(doc(as('owner'), 'importBatches', 'personalOfOutsider')));
    await assertFails(deleteDoc(doc(as('owner'), 'activityLogs', 'personalOfOutsider')));
    await assertFails(deleteDoc(doc(as('owner'), 'userSubscriptions', 'adder', 'items', 's3')));
  });

  it('o dono do projeto lê as assinaturas do projeto de cada membro (para apagar)', async () => {
    await assertSucceeds(getDocs(query(collection(as('owner'), 'userSubscriptions', 'adder', 'items'), where('projectId', '==', P))));
    await assertFails(getDocs(query(collection(as('outsider'), 'userSubscriptions', 'adder', 'items'), where('projectId', '==', P))));
  });

  it('convites: o dono lista pelo projeto e por fromUid; sem fromUid a consulta é recusada', async () => {
    await assertSucceeds(getDocs(query(collection(as('owner'), 'projectInvites'), where('projectId', '==', P), where('fromUid', '==', 'owner'))));
    await assertFails(getDocs(query(collection(as('owner'), 'projectInvites'), where('projectId', '==', P))));
  });
});

describe('fase 2: cartões do projeto para todos os membros', () => {
  beforeEach(() => seed(async (db) => {
    await setDoc(doc(db, 'creditCards', 'cardOwner'), record('owner'));
    await setDoc(doc(db, 'creditCards', 'cardOwnerPersonal'), record('owner', 'geral'));
  }));

  it('colaborador (add, view, manage) lista pelo projeto, não só os que ele criou', async () => {
    for (const uid of ['adder', 'viewer', 'manager', 'owner']) {
      const snap = await assertSucceeds(getDocs(query(collection(as(uid), 'creditCards'), where('projectId', '==', P))));
      expect(snap.docs.map((d) => d.id), uid).toEqual(['cardOwner']);
    }
  });

  it('quem não é membro e o ex-membro não listam', async () => {
    await assertFails(getDocs(query(collection(as('outsider'), 'creditCards'), where('projectId', '==', P))));
    await assertFails(getDocs(query(collection(as('removed'), 'creditCards'), where('projectId', '==', P))));
  });

  it('cartão pessoal continua só do dono (consulta por userId + geral)', async () => {
    const own = await assertSucceeds(getDocs(query(collection(as('owner'), 'creditCards'), where('userId', '==', 'owner'), where('projectId', '==', 'geral'))));
    expect(own.docs.map((d) => d.id)).toEqual(['cardOwnerPersonal']);
    await assertFails(getDocs(query(collection(as('adder'), 'creditCards'), where('userId', '==', 'owner'), where('projectId', '==', 'geral'))));
  });
});

describe('fase 2: recorrência e parcelas com id fixo', () => {
  const clone = (userId, over = {}) => ({ ...record(userId), parentId: 'rent', isRecurring: false, ...over });

  it('gravar o mesmo clone duas vezes não duplica (mesmo documento)', async () => {
    const db = as('adder');
    await assertSucceeds(setDoc(doc(db, 'transactions', 'rent_2026-03'), clone('adder')));
    await assertSucceeds(setDoc(doc(db, 'transactions', 'rent_2026-03'), clone('adder')));
    const snap = await getDocs(query(collection(db, 'transactions'), where('projectId', '==', P), where('parentId', '==', 'rent')));
    expect(snap.size).toBe(1);
  });

  it('outro membro não sobrescreve o clone de quem gerou (só o autor da raiz gera)', async () => {
    await assertSucceeds(setDoc(doc(as('adder'), 'transactions', 'rent_2026-03'), clone('adder')));
    await assertFails(setDoc(doc(as('manager'), 'transactions', 'rent_2026-03'), clone('manager')));
  });

  it('exceção e fim da série ficam na raiz (autor e quem pode incluir atualizam; view não)', async () => {
    await seed((db) => setDoc(doc(db, 'transactions', 'rent'), { ...record('adder'), isRecurring: true }));
    await assertSucceeds(updateDoc(doc(as('adder'), 'transactions', 'rent'), { skippedMonths: arrayUnion('2026-03') }));
    await assertSucceeds(updateDoc(doc(as('manager'), 'transactions', 'rent'), { recurrenceEnd: '2026-12' }));
    await assertFails(updateDoc(doc(as('viewer'), 'transactions', 'rent'), { skippedMonths: arrayUnion('2026-04') }));
  });

  it('consulta de raízes recorrentes do usuário (userId + isRecurring [+ projectId]) é aceita', async () => {
    await assertSucceeds(getDocs(query(collection(as('adder'), 'transactions'), where('userId', '==', 'adder'), where('isRecurring', '==', true))));
    await assertSucceeds(getDocs(query(collection(as('adder'), 'transactions'), where('userId', '==', 'adder'), where('isRecurring', '==', true), where('projectId', '==', P))));
  });

  it('consulta das ocorrências existentes de uma série (userId + parentId) é aceita', async () => {
    await assertSucceeds(getDocs(query(collection(as('adder'), 'transactions'), where('userId', '==', 'adder'), where('parentId', '==', 'rent'))));
    await assertFails(getDocs(query(collection(as('adder'), 'transactions'), where('parentId', '==', 'rent'))));
  });

  it('parcelas futuras: a janela de leitura por data até 60 meses à frente é aceita', async () => {
    const db = as('adder');
    await assertSucceeds(setDoc(doc(db, 'transactions', 'g_2'), { ...record('adder'), date: '2027-02-10T12:00:00.000Z' }));
    await assertSucceeds(getDocs(query(collection(db, 'transactions'), where('projectId', '==', P), where('date', '>=', '2025-06-01T00:00:00.000Z'), where('date', '<=', '2031-12-31T23:59:59.999Z'), orderBy('date', 'desc'))));
  });
});

describe('CA-73: sair do projeto', () => {
  const MEMBERS = ['adder', 'viewer', 'manager'];
  const ref = (uid) => doc(as(uid), 'projects', P);
  // The exact payload of projectService.leaveProject (same as a removal, for oneself).
  const leaveFields = (uid) => ({
    collaborators: arrayRemove(uid),
    [`collaboratorRoles.${uid}`]: deleteField(),
    [`collaboratorNames.${uid}`]: deleteField(),
    [`removedMembers.${uid}`]: serverTimestamp(),
  });

  beforeEach(() => seed((db) => updateDoc(doc(db, 'projects', P), {
    collaboratorNames: { adder: 'A', viewer: 'V', manager: 'M' },
    removedMembers: { removed: Timestamp.fromMillis(1000) },
  })));

  it('qualquer membro não dono sai e perde o acesso; o que ele lançou fica no projeto', async () => {
    for (const uid of MEMBERS) {
      await assertSucceeds(removeMember(as(uid), uid));
      await assertFails(getDoc(ref(uid)));
      await assertFails(getDocs(query(collection(as(uid), 'transactions'), where('projectId', '==', P))));
    }
    await assertSucceeds(getDoc(doc(as('owner'), 'transactions', 'txAdder')));
    await assertFails(updateDoc(doc(as('adder'), 'transactions', 'txAdder'), { amount: 1 }));
    await assertFails(deleteDoc(doc(as('adder'), 'transactions', 'txAdder')));
  });

  it('funciona em projeto sem os mapas de nomes e de removidos', async () => {
    await seed((db) => setDoc(doc(db, 'projects', P), { name: 'Antigo', userId: 'owner', collaborators: ['viewer'] }));
    await assertSucceeds(removeMember(as('viewer'), 'viewer'));
  });

  it('membro não remove outra pessoa (nem junto consigo)', async () => {
    for (const uid of MEMBERS) {
      const other = uid === 'viewer' ? 'adder' : 'viewer';
      await assertFails(removeMember(as(uid), other));
      await assertFails(updateDoc(ref(uid), { ...leaveFields(uid), collaborators: arrayRemove(uid, other) }));
      await assertFails(updateDoc(ref(uid), { ...leaveFields(uid), [`collaboratorRoles.${other}`]: deleteField() }));
      await assertFails(updateDoc(ref(uid), { ...leaveFields(uid), [`collaboratorNames.${other}`]: deleteField() }));
      await assertFails(updateDoc(ref(uid), { ...leaveFields(uid), [`removedMembers.${other}`]: serverTimestamp() }));
    }
    await assertFails(updateDoc(ref('adder'), { ...leaveFields('adder'), collaborators: [] }));
  });

  it('ao sair não altera papel, nome, dono nem qualquer outro campo', async () => {
    const extras = [
      { 'collaboratorRoles.viewer': 'manage' },
      { 'collaboratorNames.viewer': 'x' },
      { name: 'Meu' },
      { userId: 'adder' },
      { projectType: 'family' },
      { updatedAt: NOW },
      { collaborators: ['viewer', 'manager', 'outsider'] },
      { 'removedMembers.removed': deleteField() },
      { removedMembers: { adder: serverTimestamp() } },
    ];
    for (const extra of extras) {
      const fields = { ...leaveFields('adder'), ...extra };
      // A whole-map write cannot be combined with a field path inside the same map.
      if (extra.removedMembers) delete fields['removedMembers.adder'];
      await assertFails(updateDoc(ref('adder'), fields));
    }
    await assertFails(updateDoc(ref('adder'), { 'collaboratorRoles.adder': 'manage' }));
  });

  it('sair exige tirar papel e nome e registrar a hora do servidor', async () => {
    for (const key of ['collaboratorRoles.adder', 'collaboratorNames.adder', 'removedMembers.adder', 'collaborators']) {
      const fields = leaveFields('adder');
      delete fields[key];
      await assertFails(updateDoc(ref('adder'), fields));
    }
    await assertFails(updateDoc(ref('adder'), { ...leaveFields('adder'), 'removedMembers.adder': Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(ref('adder'), { ...leaveFields('adder'), 'collaboratorRoles.adder': 'manage' }));
  });

  it('dono não "sai"; estranho, ex-membro e bloqueado não gravam', async () => {
    await assertFails(updateDoc(ref('owner'), { 'collaboratorRoles.adder': 'view', userId: 'adder' }));
    for (const uid of ['outsider', 'removed', 'blocked']) {
      await assertFails(removeMember(as(uid), uid));
    }
  });

  it('quem saiu não volta sozinho nem com convite antigo; com um novo convite volta', async () => {
    const send = () => setDoc(doc(as('owner'), 'projectInvites', INVITE_ID), invite());
    await assertSucceeds(send());
    await assertSucceeds(join('invitee'));
    await assertSucceeds(send()); // left pending while still a member
    await assertSucceeds(removeMember(as('invitee'), 'invitee'));
    await assertFails(join('invitee'));
    await assertFails(join('invitee', { consume: false }));
    await assertFails(updateDoc(ref('invitee'), {
      collaborators: arrayUnion('invitee'), 'collaboratorRoles.invitee': 'manage',
    }));
    await assertFails(updateDoc(ref('invitee'), { 'removedMembers.invitee': deleteField() }));
    await assertSucceeds(send());
    await assertSucceeds(join('invitee'));
  });
});
