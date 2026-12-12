import { describe, it, expect } from 'vitest';
import { persistMissingRecurrences } from '../../services/recurrenceService.js';

const root = {
  id: 'rent', userId: 'u1', type: 'expense', amount: 1000, description: 'Aluguel', isRecurring: true,
  date: new Date(2026, 9, 5, 12).toISOString(), // outubro
};
const today = new Date(2026, 11, 11); // 11/12

// In-memory "database" + counters, injected in place of Firestore.
const makeDb = (initial = []) => {
  const db = new Map(initial.map((t) => [t.id, t]));
  const stats = { reads: 0, writes: 0 };
  return {
    db,
    stats,
    fetchExisting: async (rootId, userId) => {
      stats.reads += 1;
      return [...db.values()].filter((t) => t.parentId === rootId && t.userId === userId);
    },
    writeOne: async (clone) => {
      stats.writes += 1;
      db.set(clone.id, { ...clone, createdAt: `w${stats.writes}` }); // set = overwrite
      return [db.get(clone.id)];
    },
  };
};

const run = (env, transactions) =>
  persistMissingRecurrences({ userId: 'u1', transactions, referenceDate: today, extraRoots: [root], ...env });

describe('recorrência: nunca sobrescreve (Altair, defeito 1)', () => {
  it('lista de transações vazia (início da carga) mas ocorrências já no banco: não grava nada', async () => {
    const first = makeDb([root]);
    await run(first, [root]); // cria nov e dez
    const edited = { ...first.db.get('rent_2026-11'), amount: 1100 };
    first.db.set('rent_2026-11', edited);
    const before = first.stats.writes;

    const created = await run(first, []); // a tela ainda não carregou nada
    expect(created).toEqual([]);
    expect(first.stats.writes).toBe(before);
    expect(first.db.get('rent_2026-11').amount).toBe(1100); // edição preservada
  });

  it('editar a ocorrência e recarregar várias vezes: valor e createdAt ficam, zero escritas', async () => {
    const env = makeDb([root]);
    await run(env, [root]);
    env.db.set('rent_2026-11', { ...env.db.get('rent_2026-11'), amount: 1100 });
    const createdAtBefore = env.db.get('rent_2026-12').createdAt;
    const writes = env.stats.writes;

    for (let i = 0; i < 4; i += 1) await run(env, [...env.db.values()]);

    expect(env.stats.writes).toBe(writes);
    expect(env.db.get('rent_2026-11').amount).toBe(1100);
    expect(env.db.get('rent_2026-12').createdAt).toBe(createdAtBefore);
  });

  it('com tudo carregado e nada faltando, nem consulta ao banco', async () => {
    const env = makeDb([root]);
    await run(env, [root]);
    env.stats.reads = 0;
    await run(env, [...env.db.values()]);
    expect(env.stats.reads).toBe(0);
    expect(env.stats.writes).toBe(2);
  });

  it('só cria o mês que de fato falta', async () => {
    const env = makeDb([root]);
    await run(env, [root]);
    env.db.delete('rent_2026-12');
    env.db.set('rent', { ...root, skippedMonths: [] });
    await run(env, [...env.db.values()]);
    expect([...env.db.keys()].sort()).toEqual(['rent', 'rent_2026-11', 'rent_2026-12']);
    expect(env.stats.writes).toBe(3);
  });

  it('um erro em um mês não derruba os outros', async () => {
    const env = makeDb([root]);
    const flaky = {
      ...env,
      writeOne: async (clone) => {
        if (clone.id === 'rent_2026-11') throw new Error('permissão');
        return env.writeOne(clone);
      },
    };
    const created = await run(flaky, [root]);
    expect(created.map((t) => t.id)).toEqual(['rent_2026-12']);
  });

  it('se não dá para conferir o banco, não grava (em vez de arriscar sobrescrever)', async () => {
    const env = makeDb([root]);
    const created = await run({ ...env, fetchExisting: async () => { throw new Error('offline'); } }, [root]);
    expect(created).toEqual([]);
    expect(env.stats.writes).toBe(0);
  });
});
