import { describe, it, expect, vi, beforeEach } from 'vitest';

// Minimal in-memory Firestore: enough for equality filters, limit, batch delete.
const store = new Map(); // full path ("coll/id" or "coll/uid/items/id") -> data
const writes = [];

vi.mock('firebase/firestore', () => {
  const parent = (path) => path.split('/').slice(0, -1).join('/');
  return {
    collection: (_db, ...segments) => ({ path: segments.join('/') }),
    doc: (_db, ...segments) => ({ path: segments.join('/') }),
    where: (field, op, value) => ({ kind: 'where', field, op, value }),
    limit: (n) => ({ kind: 'limit', n }),
    query: (ref, ...constraints) => ({ ref, constraints }),
    getDocs: async ({ ref, constraints }) => {
      const filters = constraints.filter((c) => c.kind === 'where');
      const max = constraints.find((c) => c.kind === 'limit')?.n ?? Infinity;
      const docs = [...store.entries()]
        .filter(([path, data]) => parent(path) === ref.path && filters.every((f) => data[f.field] === f.value))
        .slice(0, max)
        .map(([path, data]) => ({ id: path.split('/').pop(), ref: { path }, data: () => data }));
      return { empty: docs.length === 0, size: docs.length, docs };
    },
    writeBatch: () => {
      const ops = [];
      return {
        delete: (ref) => ops.push(ref.path),
        commit: async () => ops.forEach((p) => { store.delete(p); writes.push(p); }),
      };
    },
  };
});

import { deleteProjectData, getProjectMemberUids, PROJECT_COLLECTIONS } from '../../services/projectCascade.js';

const project = {
  id: 'projA',
  userId: 'owner',
  collaborators: ['adder'],
  collaboratorRoles: { adder: 'add', gone: 'add' },
  removedMembers: { gone: 'ts' },
};

const put = (path, data) => store.set(path, data);

beforeEach(() => {
  store.clear();
  writes.length = 0;
});

describe('excluir projeto apaga os dados do projeto (D1)', () => {
  it('lista dono, colaboradores e quem já saiu', () => {
    expect(getProjectMemberUids(project).sort()).toEqual(['adder', 'gone', 'owner']);
  });

  it('cobre todas as coleções com projectId', () => {
    expect(PROJECT_COLLECTIONS).toEqual(
      expect.arrayContaining(['transactions', 'tasks', 'creditCards', 'importBatches', 'purchaseInvoices', 'activityLogs', 'savingsScenarios'])
    );
  });

  it('apaga tudo do projeto, de todos os autores, e nada de fora', async () => {
    for (const name of PROJECT_COLLECTIONS) {
      put(`${name}/own`, { projectId: 'projA', userId: 'owner' });
      put(`${name}/other`, { projectId: 'projA', userId: 'adder' });
      put(`${name}/elsewhere`, { projectId: 'projB', userId: 'owner' });
      put(`${name}/personal`, { projectId: null, userId: 'owner' });
    }
    put('projectInvites/projA_x@y.test', { projectId: 'projA', fromUid: 'owner' });
    put('projectInvites/projB_x@y.test', { projectId: 'projB', fromUid: 'owner' });
    put('userSubscriptions/adder/items/s1', { projectId: 'projA' });
    put('userSubscriptions/gone/items/s2', { projectId: 'projA' });
    put('userSubscriptions/adder/items/s3', { projectId: null });
    put('budgets/owner_projA', { projectId: 'projA' });
    put('budgets/owner', { projectId: null });

    const report = await deleteProjectData({}, project, 'owner');

    for (const name of PROJECT_COLLECTIONS) {
      expect(store.has(`${name}/own`)).toBe(false);
      expect(store.has(`${name}/other`)).toBe(false);
      expect(store.has(`${name}/elsewhere`)).toBe(true);
      expect(store.has(`${name}/personal`)).toBe(true);
      expect(report[name]).toBe(2);
    }
    expect(store.has('projectInvites/projA_x@y.test')).toBe(false);
    expect(store.has('projectInvites/projB_x@y.test')).toBe(true);
    expect(store.has('userSubscriptions/adder/items/s1')).toBe(false);
    expect(store.has('userSubscriptions/gone/items/s2')).toBe(false);
    expect(store.has('userSubscriptions/adder/items/s3')).toBe(true);
    expect(store.has('budgets/owner_projA')).toBe(false);
    expect(store.has('budgets/owner')).toBe(true);
    expect(store.has('projects/projA')).toBe(false); // o documento do projeto não é tocado aqui
  });

  it('apaga em partes quando há muitos documentos', async () => {
    for (let i = 0; i < 950; i += 1) put(`transactions/t${i}`, { projectId: 'projA' });
    const report = await deleteProjectData({}, project, 'owner');
    expect(report.transactions).toBe(950);
    expect([...store.keys()].some((k) => k.startsWith('transactions/'))).toBe(false);
  });

  it('só convites enviados pelo próprio dono são consultados (as regras exigem)', async () => {
    put('projectInvites/projA_a@y.test', { projectId: 'projA', fromUid: 'someoneElse' });
    await deleteProjectData({}, project, 'owner');
    expect(store.has('projectInvites/projA_a@y.test')).toBe(true);
  });

  it('recusa projeto sem id', async () => {
    await expect(deleteProjectData({}, { userId: 'owner' }, 'owner')).rejects.toThrow();
  });
});
