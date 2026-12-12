import { describe, it, expect } from 'vitest';
import {
  buildCashFlowForecast,
  projectFutureTransactions,
  projectRecurringTransactions,
  projectSubscriptions,
} from '../cashFlowForecast.js';
import { buildInstallmentGroup } from '../installments.js';
import { computeSpendBaseline, computeMonthSpendForecast, isFixedCommitment } from '../spendForecast.js';
import { computeForecast } from '../financeCalculations.js';

const at = (y, m, d) => new Date(y, m - 1, d, 12).toISOString();
const exp = (id, amount, date, over = {}) => ({ id, type: 'expense', amount, description: id, date, ...over });

describe('fluxo de caixa: receitas recorrentes e parceladas (A6)', () => {
  it('receita recorrente entra em todos os meses futuros, sem repetir no mês da própria raiz', () => {
    const salary = { id: 's', type: 'income', amount: 5000, description: 'Salário', isRecurring: true, date: at(2026, 1, 5) };
    expect(projectRecurringTransactions([salary], 2026, 1)).toHaveLength(0); // mês da raiz já é real
    expect(projectRecurringTransactions([salary], 2026, 2)[0]).toMatchObject({ type: 'income', amount: 5000 });

    const f = buildCashFlowForecast({ transactions: [salary], monthsAhead: 3, referenceDate: new Date(2026, 2, 10) });
    expect(f.months.map((m) => m.projectedIncome)).toEqual([5000, 5000, 5000]);
  });

  it('mês excluído e série encerrada não entram na previsão', () => {
    const rent = exp('rent', 1000, at(2026, 1, 5), { isRecurring: true, skippedMonths: ['2026-05'], recurrenceEnd: '2026-07' });
    expect(projectRecurringTransactions([rent], 2026, 4)).toHaveLength(1);
    expect(projectRecurringTransactions([rent], 2026, 5)).toHaveLength(0);
    expect(projectRecurringTransactions([rent], 2026, 8)).toHaveLength(0);
  });

  it('parcelas já gravadas contam uma vez no mês certo (não são projetadas de novo)', () => {
    const docs = buildInstallmentGroup(
      { description: 'TV', amount: 200, type: 'expense' },
      { groupId: 'g', total: 6, current: 1, firstDate: new Date(2026, 2, 10, 12) }
    );
    // referência: março; abril traz a parcela 2 como lançamento real
    const month = projectFutureTransactions({ transactions: docs, year: 2026, month: 4 });
    expect(month.breakdown.scheduledExpense).toBe(200);
    expect(month.breakdown.installmentExpense).toBe(0);
    expect(month.projectedExpenses).toBe(200);
  });

  it('parcelas antigas (só a atual gravada) continuam projetadas', () => {
    const legacy = exp('nb', 300, at(2026, 1, 15), { isInstallment: true, installments: 12, installmentNumber: 4 });
    const may = projectFutureTransactions({ transactions: [legacy], year: 2026, month: 5 });
    expect(may.breakdown.installmentExpense).toBe(300);
  });
});

describe('fluxo de caixa: assinatura não conta em dobro (A7)', () => {
  const netflixCharges = [2, 3, 4].map((m) => exp(`n${m}`, 55, at(2026, m, 8), { description: 'Netflix' }));
  const sub = { id: 'sub-netflix', name: 'Netflix', merchant: 'Netflix', averageAmount: 55 };

  it('a média variável não inclui a cobrança que a assinatura já projeta', () => {
    const withSub = buildCashFlowForecast({
      transactions: netflixCharges, subscriptions: [sub], monthsAhead: 1, referenceDate: new Date(2026, 4, 10),
    });
    expect(withSub.variableExpenseBaseline).toBe(0);
    expect(withSub.months[0].breakdown.subscriptionExpense).toBe(55);
    expect(withSub.months[0].projectedExpenses).toBe(55); // antes: 55 (média) + 55 (assinatura)
  });

  it('assinatura que também é recorrente conta uma vez só', () => {
    const root = exp('r', 55, at(2026, 1, 8), { description: 'Netflix', isRecurring: true });
    expect(projectSubscriptions([sub], 2026, 6, [root])).toHaveLength(0);
    const month = projectFutureTransactions({ transactions: [root], subscriptions: [sub], year: 2026, month: 6 });
    expect(month.projectedExpenses).toBe(55);
  });

  it('se o mês já tem a cobrança lançada, a assinatura não é somada por cima', () => {
    const real = exp('x', 55, at(2026, 6, 8), { description: 'Netflix' });
    const month = projectFutureTransactions({ transactions: [real], subscriptions: [sub], year: 2026, month: 6 });
    expect(month.projectedExpenses).toBe(55);
  });
});

describe('motor único de previsão de gasto', () => {
  const ref = new Date(2026, 5, 10, 12); // 10/06

  it('compromissos fixos (recorrência, parcelas) ficam fora da média variável', () => {
    const history = [3, 4, 5].flatMap((m) => [
      exp(`mercado${m}`, 900, at(2026, m, 12)),
      exp(`aluguel${m}`, 1000, at(2026, m, 5), { parentId: 'rent' }),
      exp(`tv${m}`, 200, at(2026, m, 6), { installmentGroupId: 'g', isInstallment: true }),
    ]);
    expect(history.filter(isFixedCommitment)).toHaveLength(6);
    const base = computeSpendBaseline(history, ref);
    expect(base.variableSpent).toBe(2700);
    expect(base.totalSpent).toBe(2700 + 3600);
    expect(base.variableMonthAverage).toBe(900);
  });

  it('o gasto agendado do mês (dia futuro) já está no total e não é somado de novo na média', () => {
    const history = [3, 4, 5].map((m) => exp(`mercado${m}`, 900, at(2026, m, 12)));
    const june = [
      exp('mercado-jun', 100, at(2026, 6, 2)),
      exp('aluguel-jun', 1000, at(2026, 6, 28), { parentId: 'rent' }), // ainda vai vencer
    ];
    const f = computeMonthSpendForecast([...history, ...june], ref);
    expect(f.currentMonthSpent).toBe(1100);
    const daily = 2700 / 92;
    expect(f.forecastAmount).toBeCloseTo(1100 + daily * 20, 5);
  });

  it('Hub, chat e fluxo de caixa usam o mesmo motor', () => {
    const txs = [exp('a', 900, at(2026, 5, 3)), exp('b', 100, at(2026, 6, 2))];
    expect(computeForecast(txs, ref)).toEqual(computeMonthSpendForecast(txs, ref));
    const cash = buildCashFlowForecast({ transactions: txs, monthsAhead: 1, referenceDate: ref });
    expect(cash.variableExpenseBaseline).toBeCloseTo(computeSpendBaseline(txs, ref).monthlyVariableAverage, 8);
  });
});

import { detectSubscriptions } from '../subscriptionDetection.js';

describe('compra parcelada e recorrência não viram "assinatura" (Altair, defeito 2)', () => {
  const group = buildInstallmentGroup(
    { description: 'Geladeira', amount: 100, type: 'expense' },
    { groupId: 'g', total: 10, current: 1, firstDate: new Date(2026, 0, 10, 12) }
  );
  const ref = new Date(2026, 3, 15); // abril: parcelas 1-4 passadas, 5-10 futuras

  it('detectSubscriptions ignora parcelas (novas e antigas) e recorrências explícitas', () => {
    expect(detectSubscriptions(group)).toEqual([]);
    const legacy = [1, 2, 3].map((n) => exp(`l${n}`, 100, at(2026, n, 10), { description: 'TV', isInstallment: true, installments: 6, installmentNumber: n }));
    expect(detectSubscriptions(legacy)).toEqual([]);
    const rent = [1, 2, 3].map((m) => exp(`a${m}`, 1000, at(2026, m, 5), { description: 'Aluguel', isRecurring: m === 1, parentId: m === 1 ? undefined : 'a1' }));
    expect(detectSubscriptions(rent)).toEqual([]);
  });

  it('assinatura de verdade continua sendo detectada', () => {
    const netflix = [1, 2, 3].map((m) => exp(`n${m}`, 55, at(2026, m, 8), { description: 'Netflix' }));
    expect(detectSubscriptions(netflix)).toHaveLength(1);
  });

  it('o fluxo de caixa não projeta R$100 por cima das parcelas (nem depois da última)', () => {
    const subs = detectSubscriptions(group);
    const f = buildCashFlowForecast({ transactions: group, subscriptions: subs, monthsAhead: 8, referenceDate: ref });
    // maio a outubro: 1 parcela real por mês; novembro e dezembro: nada
    expect(f.months.slice(0, 6).map((m) => m.projectedExpenses)).toEqual([100, 100, 100, 100, 100, 100]);
    expect(f.months.slice(6).map((m) => m.projectedExpenses)).toEqual([0, 0]);
  });

  it('Hub, chat e fluxo usam a mesma taxa variável e o mesmo total para o mês', () => {
    const history = [...group, ...[1, 2, 3].map((m) => exp(`m${m}`, 600, at(2026, m, 12)))];
    const hub = computeForecast(history, ref);
    const f = buildCashFlowForecast({ transactions: history, monthsAhead: 1, referenceDate: ref });
    const may = f.months[0];
    // mesma taxa diária variável (sem parcelas) nas duas telas
    expect(may.breakdown.variableExpense).toBeCloseTo(hub.dailyVariableAverage * 31, 8);
    expect(hub.forecastAmount - hub.currentMonthSpent).toBeCloseTo(hub.dailyVariableAverage * hub.daysRemaining, 8);
    // total de maio no fluxo = parcela real + variável; nada de assinatura fantasma
    expect(may.projectedExpenses).toBeCloseTo(100 + hub.dailyVariableAverage * 31, 8);
  });
});
