import { describe, it, expect } from 'vitest';
import { buildDeleteChoices, previousMonth } from '../deleteChoices.js';

describe('buildDeleteChoices', () => {
  it('lancamento simples: uma opcao', () => {
    const c = buildDeleteChoices({ id: 'a', description: 'Mercado' }, []);
    expect(c.options.map((o) => o.id)).toEqual(['only']);
  });
  it('ocorrencia de recorrencia oferece encerrar a serie', () => {
    const c = buildDeleteChoices({ id: 'a_2026-05', parentId: 'a' }, []);
    expect(c.options.map((o) => o.id)).toEqual(['only', 'end']);
  });
  it('raiz com historico usa singular/plural corretos', () => {
    const root = { id: 'r', isRecurring: true, description: 'Aluguel' };
    const one = buildDeleteChoices(root, [root, { id: 'c1', parentId: 'r' }]);
    expect(one.message).toContain('1 ocorrência gerada');
    expect(one.options[1].label).toContain('1 ocorrência');
    const two = buildDeleteChoices(root, [root, { id: 'c1', parentId: 'r' }, { id: 'c2', parentId: 'r' }]);
    expect(two.options[0].label).toContain('2 ocorrências');
  });
  it('parcelas: singular "1 parcela seguinte"', () => {
    const mk = (n) => ({ id: 'p' + n, installmentGroupId: 'g', installmentNumber: n, installments: 3, type: 'expense', date: new Date(2026, n, 5, 12).toISOString() });
    const list = [mk(1), mk(2)];
    const c = buildDeleteChoices(list[0], list);
    const following = c.options.find((o) => o.id === 'following');
    expect(following.label).toContain('1 parcela seguinte');
    expect(following.label).not.toContain('1 parcelas');
  });
});

describe('previousMonth', () => {
  it('vira o ano em janeiro', () => {
    expect(previousMonth(2026, 1)).toEqual({ year: 2025, month: 12 });
    expect(previousMonth(2026, 5)).toEqual({ year: 2026, month: 4 });
  });
});
