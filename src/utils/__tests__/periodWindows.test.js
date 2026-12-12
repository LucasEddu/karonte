import { describe, it, expect } from 'vitest';
import { computeMonthlyEvolutionForPeriod, getMonthEnd } from '../periodWindows.js';

const tx = (date, amount, type = 'expense') => ({ id: date + amount, type, amount, date: new Date(date).toISOString() });

describe('computeMonthlyEvolutionForPeriod', () => {
  it('regressao B2: soma o mes inteiro, nao so o dia 1', () => {
    const txs = [tx('2026-06-01T12:00:00', 100), tx('2026-06-08T12:00:00', 900), tx('2026-06-30T20:00:00', 50)];
    const data = computeMonthlyEvolutionForPeriod(txs, 6, 2026);
    expect(data).toHaveLength(6);
    expect(data[5].Despesas).toBe(1050);
  });

  it('inclui receitas e meses anteriores da janela', () => {
    const txs = [tx('2026-01-15T12:00:00', 200, 'income'), tx('2026-02-28T23:00:00', 40), tx('2025-12-31T12:00:00', 999)];
    const data = computeMonthlyEvolutionForPeriod(txs, 6, 2026);
    expect(data[0].Receitas).toBe(200); // janeiro e o primeiro de 6 meses
    expect(data[1].Despesas).toBe(40);
    expect(data.reduce((s, m) => s + m.Despesas, 0)).toBe(40); // dezembro/2025 fora
  });
});

describe('getMonthEnd', () => {
  it('retorna o ultimo dia do mes', () => {
    expect(getMonthEnd(2, 2028).getDate()).toBe(29);
    expect(getMonthEnd(12, 2026).getDate()).toBe(31);
  });
});

import { computeForecastForPeriod } from '../periodWindows.js';

describe('computeForecastForPeriod (regressao B2)', () => {
  const t = (date, amount) => ({ id: date, type: 'expense', amount, date: new Date(date).toISOString() });
  const today = new Date(2026, 5, 10, 15, 0, 0); // 10/06/2026

  it('no mes atual conta tudo gasto ate hoje (dia 1 e dia 8), nao so o dia 1', () => {
    const txs = [t('2026-06-01T12:00:00', 100), t('2026-06-08T12:00:00', 900)];
    const f = computeForecastForPeriod(txs, 6, 2026, today);
    expect(f.currentMonthSpent).toBe(1000);
    expect(f.forecastAmount).toBeGreaterThanOrEqual(1000);
  });

  it('projeta usando a media dos 3 meses cheios anteriores', () => {
    // 900 em cada um de mar/abr/mai (2700 em 92 dias) => ~29,35/dia, 20 dias restantes
    const txs = [t('2026-03-15T12:00:00', 900), t('2026-04-15T12:00:00', 900), t('2026-05-15T12:00:00', 900), t('2026-06-02T12:00:00', 100)];
    const f = computeForecastForPeriod(txs, 6, 2026, today);
    expect(f.forecastAmount).toBeCloseTo(100 + (2700 / 92) * 20, 0);
    expect(f.monthlyAverage).toBeCloseTo((2700 / 92) * 30, 0);
  });

  it('mes passado: previsao e o total real', () => {
    const txs = [t('2026-05-01T12:00:00', 100), t('2026-05-28T12:00:00', 400)];
    const f = computeForecastForPeriod(txs, 5, 2026, today);
    expect(f.currentMonthSpent).toBe(500);
    expect(f.forecastAmount).toBe(500);
  });

  it('despesa no ultimo dia do mes entra', () => {
    const f = computeForecastForPeriod([t('2026-05-31T22:00:00', 70)], 5, 2026, today);
    expect(f.currentMonthSpent).toBe(70);
  });
});

import { getYearOptions } from '../periodWindows.js';

describe('getYearOptions', () => {
  const now = new Date(2026, 11, 11);
  it('inclui ano anterior, atual e +2 por padrao', () => {
    expect(getYearOptions([], 2026, now)).toEqual([2025, 2026, 2027, 2028]);
  });
  it('estende ao intervalo dos dados e ao ano selecionado', () => {
    const txs = [{ date: new Date(2023, 3, 1).toISOString() }, { date: new Date(2030, 0, 10).toISOString() }];
    expect(getYearOptions(txs, 2026, now)).toEqual([2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030]);
    expect(getYearOptions([], 2032, now).at(-1)).toBe(2032);
  });
});
