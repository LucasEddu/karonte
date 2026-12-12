import { describe, it, expect } from 'vitest';
import {
  buildInstallmentGroup,
  getFollowingInstallments,
  getLegacyInstallmentProjections,
  projectLegacyInstallmentsForMonth,
  MAX_INSTALLMENTS,
} from '../installments.js';

const base = { description: 'Notebook', amount: 300, type: 'expense', paymentMethod: 'card', cardId: 'c1' };

describe('parcelas: modelo novo (todas gravadas)', () => {
  it('"3 de 10" grava as parcelas 3 a 10, uma por mês, com o mesmo grupo', () => {
    const docs = buildInstallmentGroup(base, {
      groupId: 'g1', total: 10, current: 3, firstDate: new Date(2026, 4, 15, 12),
    });
    expect(docs).toHaveLength(8);
    expect(docs.map((d) => d.installmentNumber)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(docs.map((d) => d.installmentGroupId))).toEqual(new Set(['g1']));
    expect(docs[0].id).toBe('g1_3');
    expect(docs.every((d) => d.installments === 10 && d.isInstallment)).toBe(true);
    // maio, junho, julho...
    expect(docs.map((d) => new Date(d.date).getMonth() + 1)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('a parcela do mês aparece no mês certo, uma vez só (ids estáveis)', () => {
    const again = buildInstallmentGroup(base, { groupId: 'g1', total: 4, current: 1, firstDate: new Date(2026, 0, 10, 12) });
    const twice = buildInstallmentGroup(base, { groupId: 'g1', total: 4, current: 1, firstDate: new Date(2026, 0, 10, 12) });
    expect(again.map((d) => d.id)).toEqual(twice.map((d) => d.id));
    const march = again.filter((d) => new Date(d.date).getMonth() === 2);
    expect(march).toHaveLength(1);
    expect(march[0].installmentNumber).toBe(3);
  });

  it('dia 31 não estoura o mês nem acumula desvio (31/jan -> 28/fev -> 31/mar)', () => {
    const docs = buildInstallmentGroup(base, { groupId: 'g2', total: 4, current: 1, firstDate: new Date(2026, 0, 31, 12) });
    const days = docs.map((d) => new Date(d.date).getDate());
    const months = docs.map((d) => new Date(d.date).getMonth() + 1);
    expect(months).toEqual([1, 2, 3, 4]);
    expect(days).toEqual([31, 28, 31, 30]);
  });

  it('recusa totais fora do limite e parcela atual inválida', () => {
    const args = { groupId: 'g', firstDate: new Date(2026, 0, 1) };
    expect(() => buildInstallmentGroup(base, { ...args, total: 1, current: 1 })).toThrow();
    expect(() => buildInstallmentGroup(base, { ...args, total: MAX_INSTALLMENTS + 1, current: 1 })).toThrow();
    expect(() => buildInstallmentGroup(base, { ...args, total: 5, current: 6 })).toThrow();
    expect(() => buildInstallmentGroup(base, { ...args, total: 5, current: 0 })).toThrow();
  });

  it('lista as parcelas seguintes do grupo (para "excluir esta e as próximas")', () => {
    const docs = buildInstallmentGroup(base, { groupId: 'g3', total: 5, current: 1, firstDate: new Date(2026, 0, 10, 12) });
    const following = getFollowingInstallments(docs, docs[1]);
    expect(following.map((d) => d.installmentNumber)).toEqual([3, 4, 5]);
  });
});

describe('parcelas: lançamentos antigos (só a parcela atual) sem contar em dobro (A5)', () => {
  const legacy = (n, month, over = {}) => ({
    id: `l${n}`,
    type: 'expense',
    amount: 100,
    description: 'Geladeira',
    isInstallment: true,
    installments: 6,
    installmentNumber: n,
    date: new Date(2026, month - 1, 10, 12).toISOString(),
    ...over,
  });

  it('projeta as parcelas que faltam de um lançamento antigo', () => {
    const p = getLegacyInstallmentProjections([legacy(2, 2)]);
    expect(p.map((x) => x.installmentNumber)).toEqual([3, 4, 5, 6]);
    expect(p[0]).toMatchObject({ year: 2026, month: 3 });
  });

  it('2/6 e 3/6 lançadas à mão formam UMA série: não projeta duas vezes o mesmo mês', () => {
    const txs = [legacy(2, 2), legacy(3, 3, { description: 'Geladeira (3/6)' })];
    const april = projectLegacyInstallmentsForMonth(txs, 2026, 4);
    expect(april).toHaveLength(1);
    expect(april[0].installmentNumber).toBe(4);
    // sem o agrupamento, cada "raiz" projetaria o mês de abril
    expect(getLegacyInstallmentProjections(txs).filter((p) => p.installmentNumber === 4)).toHaveLength(1);
  });

  it('parcelas do modelo novo (com grupo) nunca são projetadas', () => {
    const docs = buildInstallmentGroup(base, { groupId: 'g', total: 6, current: 1, firstDate: new Date(2026, 0, 10, 12) });
    expect(getLegacyInstallmentProjections(docs)).toEqual([]);
  });
});
