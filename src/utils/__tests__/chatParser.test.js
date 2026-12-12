import { describe, it, expect } from 'vitest';
import { processChatMessage } from '../chatParser.js';

const baseCtx = {
  balance: 500,
  totalExpense: 300,
  totalIncome: 800,
  categoryStats: [{ name: 'Alimentação', total: 150 }],
  calculateForecast: () => ({
    currentMonthSpent: 300,
    forecastAmount: 400,
    monthlyAverage: 350,
    variationPct: 10,
    isHigh: false,
  }),
  expenseCategories: ['Alimentação', 'Transporte'],
  customCategories: { expense: [], income: [] },
  getCategoryBudgetInfoForCat: () => ({ limit: 0, pct: 0, isOver80: false, isOver100: false }),
};

describe('chatParser', () => {
  it('responde consulta de saldo', () => {
    const result = processChatMessage('qual meu saldo?', baseCtx);
    expect(result.type).toBe('answer');
    expect(result.text).toContain('500');
  });

  it('cria ação para gasto com valor', () => {
    const result = processChatMessage('50 pizza', baseCtx);
    expect(result.type).toBe('action');
    expect(result.payload.amount).toBe(50);
    expect(result.payload.type).toBe('expense');
  });
});

describe('chatParser: valores e tipo (regressoes B7)', () => {
  const parse = (t) => processChatMessage(t, baseCtx);

  it('"1.500 aluguel" vale 1500, nao 1,50', () => {
    const r = parse('1.500 aluguel');
    expect(r.type).toBe('action');
    expect(r.payload.amount).toBe(1500);
  });

  it('entende milhar com centavos, decimal e k', () => {
    expect(parse('1.500,50 aluguel').payload.amount).toBe(1500.5);
    expect(parse('50,5 lanche').payload.amount).toBe(50.5);
    expect(parse('1.5k salario').payload.amount).toBe(1500);
    expect(parse('2 mil reforma').payload.amount).toBe(2000);
    expect(parse('R$ 35 uber').payload.amount).toBe(35);
  });

  it('"recebi 200" e receita', () => {
    const r = parse('recebi 200');
    expect(r.type).toBe('action');
    expect(r.payload.type).toBe('income');
    expect(r.payload.amount).toBe(200);
  });

  it('"gasto de 50 com uber" registra em vez de responder o total', () => {
    const r = parse('gasto de 50 com uber');
    expect(r.type).toBe('action');
    expect(r.payload.amount).toBe(50);
    expect(r.payload.type).toBe('expense');
  });

  it('descricao limpa: "gasto de 50 com uber" vira "Uber" (nao "Gasto decom uber")', () => {
    expect(parse('gasto de 50 com uber').payload.description).toBe('Uber');
    expect(parse('ontem gastei 30 com café').payload.description.toLowerCase()).toBe('cafe');
    expect(parse('50 pizza').payload.description).toBe('Pizza');
    expect(parse('1.500 aluguel').payload.description).toBe('Aluguel');
  });

  it('consultas sem valor continuam respondendo', () => {
    expect(parse('quanto gastei?').type).toBe('answer');
    expect(parse('recebi quanto?').type).toBe('answer');
    expect(parse('maior gasto do mês').text).toContain('Alimentação');
  });

  it('"anteontem" volta dois dias', () => {
    const r = parse('anteontem 20 padaria');
    const diff = Math.round((Date.now() - new Date(r.payload.date)) / 86400000);
    expect(diff).toBe(2);
    expect(r.payload.description.toLowerCase()).not.toContain('ante');
  });
});
