import { describe, it, expect } from 'vitest';
import {
  recurrenceCloneId,
  getRecurringRoots,
  hasRecurrenceForMonth,
  buildRecurrenceClone,
  listMissingRecurrenceMonths,
  occurrenceMonthKey,
} from '../recurrence.js';

const root = (over = {}) => ({
  id: 'rent',
  userId: 'u1',
  type: 'expense',
  amount: 1000,
  description: 'Aluguel',
  isRecurring: true,
  date: new Date(2026, 0, 28, 12).toISOString(), // 28/01/2026
  ...over,
});

/**
 * Simulates what the app does on every load: generate the missing clones and "write" them
 * into a store keyed by document id (like Firestore setDoc), then read the store back.
 */
const reload = (store, rootTx, referenceDate, options) => {
  const current = [...store.values()];
  const missing = listMissingRecurrenceMonths(rootTx, current, referenceDate, options);
  for (const { year, month } of missing) {
    const clone = buildRecurrenceClone(rootTx, year, month);
    store.set(clone.id, clone); // same id => overwrite, never a second copy
  }
  return missing.length;
};

describe('recorrência: sem duplicar (C2)', () => {
  it('gera o clone do mês atual mesmo com o dia ainda no futuro e não repete a cada recarga', () => {
    const store = new Map([['rent', root()]]);
    const today = new Date(2026, 2, 10, 9); // 10/03: o dia 28 ainda não chegou

    expect(reload(store, root(), today)).toBe(2); // fev e mar
    expect(reload(store, root(), today)).toBe(0); // recarga 2
    expect(reload(store, root(), today)).toBe(0); // recarga 3

    const clones = [...store.values()].filter((t) => t.parentId === 'rent');
    expect(clones).toHaveLength(2);
    const march = store.get('rent_2026-03');
    expect(new Date(march.date).getDate()).toBe(28); // dia futuro, é isso mesmo
  });

  it('o mesmo mês sempre resulta no mesmo id (duas abas gravam o mesmo documento)', () => {
    const a = buildRecurrenceClone(root(), 2026, 3);
    const b = buildRecurrenceClone(root(), 2026, 3);
    expect(a.id).toBe(b.id);
    expect(a.id).toBe(recurrenceCloneId('rent', 2026, 3));
    expect(a.id).toBe('rent_2026-03');
  });

  it('o clone não carrega as exceções da raiz nem vira raiz', () => {
    const clone = buildRecurrenceClone(root({ skippedMonths: ['2026-02'], recurrenceEnd: '2026-12' }), 2026, 3);
    expect(clone.isRecurring).toBe(false);
    expect(clone.parentId).toBe('rent');
    expect(clone.skippedMonths).toBeUndefined();
    expect(clone.recurrenceEnd).toBeUndefined();
  });

  it('reconhece clones antigos (id aleatório) pelo parentId e mês: não cria outro em cima', () => {
    const legacyClone = { id: 'xyz', parentId: 'rent', userId: 'u1', date: new Date(2026, 1, 28, 12).toISOString() };
    expect(hasRecurrenceForMonth([legacyClone], 'rent', 2026, 2)).toBe(true);
    const missing = listMissingRecurrenceMonths(root(), [root(), legacyClone], new Date(2026, 2, 10));
    expect(missing.map((m) => m.monthKey)).toEqual(['2026-03']);
  });

  it('dia 31 cai no último dia do mês curto', () => {
    const r = root({ date: new Date(2026, 0, 31, 12).toISOString() });
    expect(new Date(buildRecurrenceClone(r, 2026, 2).date).getDate()).toBe(28);
    expect(new Date(buildRecurrenceClone(r, 2026, 4).date).getDate()).toBe(30);
  });
});

describe('recorrência: exclusão que sobrevive à recarga (C3)', () => {
  it('mês excluído (skippedMonths na raiz) não é recriado', () => {
    const r = root({ skippedMonths: ['2026-02'] });
    const store = new Map([['rent', r]]);
    reload(store, r, new Date(2026, 3, 10)); // fev, mar, abr
    expect(store.has('rent_2026-02')).toBe(false);
    expect(store.has('rent_2026-03')).toBe(true);
    expect(store.has('rent_2026-04')).toBe(true);
  });

  it('simula excluir uma ocorrência: some e continua sumida depois de recarregar', () => {
    let r = root();
    const store = new Map([['rent', r]]);
    reload(store, r, new Date(2026, 2, 10));
    const occurrence = store.get('rent_2026-03');

    // o app grava a exceção na raiz e apaga o clone
    r = { ...r, skippedMonths: [...(r.skippedMonths || []), occurrenceMonthKey(occurrence)] };
    store.set('rent', r);
    store.delete(occurrence.id);

    expect(reload(store, r, new Date(2026, 2, 10))).toBe(0);
    expect(store.has('rent_2026-03')).toBe(false);
  });

  it('série encerrada (recurrenceEnd) não gera meses depois do fim', () => {
    const r = root({ recurrenceEnd: '2026-03' });
    const missing = listMissingRecurrenceMonths(r, [r], new Date(2026, 6, 1));
    expect(missing.map((m) => m.monthKey)).toEqual(['2026-02', '2026-03']);
  });

  it('raiz excluída: sem raiz não há o que gerar', () => {
    expect(getRecurringRoots([{ id: 'c', parentId: 'rent', userId: 'u1' }], 'u1')).toEqual([]);
  });
});

describe('recorrência: escopo e janela (A2, A4)', () => {
  it('só gera a partir de raízes do próprio usuário e do projeto ativo', () => {
    const personal = root({ id: 'p' });
    const inProject = root({ id: 'q', projectId: 'projA' });
    const otherUser = root({ id: 'o', userId: 'u2' });
    const all = [personal, inProject, otherUser];
    expect(getRecurringRoots(all, 'u1', 'projA').map((t) => t.id)).toEqual(['q']);
    expect(getRecurringRoots(all, 'u1', null).map((t) => t.id)).toEqual(['p']);
    expect(getRecurringRoots(all, 'u1', 'geral').map((t) => t.id)).toEqual(['p']);
  });

  it('raiz antiga (fora da janela) só gera meses dentro da janela carregada', () => {
    const old = root({ date: new Date(2024, 0, 5, 12).toISOString() });
    const ref = new Date(2026, 2, 10);
    const earliest = new Date(2024, 8, 1); // 18 meses antes de mar/2026
    const missing = listMissingRecurrenceMonths(old, [old], ref, { earliest });
    expect(missing[0].monthKey).toBe('2024-09');
    expect(missing.at(-1).monthKey).toBe('2026-03');
  });
});

describe('recorrência: ressalvas do Arcturus', () => {
  it('documento de outro autor com o id do clone não esconde o mês faltante', () => {
    const squatter = { id: 'rent_2026-03', parentId: 'rent', userId: 'intruso', date: new Date(2026, 2, 28, 12).toISOString() };
    const wrongParent = { id: 'rent_2026-02', parentId: 'outra', userId: 'u1', date: new Date(2026, 1, 28, 12).toISOString() };
    expect(hasRecurrenceForMonth([squatter], 'rent', 2026, 3, 'u1')).toBe(false);
    expect(hasRecurrenceForMonth([wrongParent], 'rent', 2026, 2, 'u1')).toBe(false);
    const missing = listMissingRecurrenceMonths(root(), [root(), squatter, wrongParent], new Date(2026, 2, 10));
    expect(missing.map((m) => m.monthKey)).toEqual(['2026-02', '2026-03']);
  });

  it('raiz legada com projectId "geral" gera clone pessoal (sem projectId); de projeto mantém', () => {
    const legacy = buildRecurrenceClone(root({ projectId: 'geral' }), 2026, 3);
    expect('projectId' in legacy).toBe(false);
    expect(buildRecurrenceClone(root({ projectId: 'projA' }), 2026, 3).projectId).toBe('projA');
  });
});
