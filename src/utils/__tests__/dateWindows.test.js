import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/transactionService.js', () => ({
  getTransactionsForMonths: vi.fn(async () => []),
  getTransactionsForDateWindow: vi.fn(async () => []),
}));

import {
  parseLocalDate,
  startOfLocalDay,
  endOfLocalDay,
  getLoadWindow,
  addMonthsClamped,
  addMonthsToYearMonth,
} from '../dateUtils.js';
import { filterTransactionsInMemory, invalidateAllScopeCaches } from '../dataCache.js';
import { filterTransactionsByDateRange, getPeriodPreset } from '../periodComparison.js';
import {
  loadTransactionsForScope,
  loadTransactionsForImportWindow,
  getWindowForMonthsBack,
} from '../transactionLoader.js';
import { getTransactionsForMonths, getTransactionsForDateWindow } from '../../services/transactionService.js';

const tx = (id, y, m, d, hour = 12) => ({ id, type: 'expense', amount: 10, date: new Date(y, m - 1, d, hour).toISOString() });

beforeEach(() => {
  invalidateAllScopeCaches();
  vi.clearAllMocks();
});

describe('datas "AAAA-MM-DD" são dias locais (A10)', () => {
  it('parseLocalDate não volta um dia', () => {
    const d = parseLocalDate('2026-03-31');
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 3, 31]);
    expect(endOfLocalDay('2026-03-31').getDate()).toBe(31);
    expect(startOfLocalDay('2026-03-31').getHours()).toBe(0);
  });

  it('filtro em memória inclui o último dia da janela, até 23:59', () => {
    const list = [tx('a', 2026, 3, 31, 22), tx('b', 2026, 4, 1, 1)];
    const got = filterTransactionsInMemory(list, { startDate: '2026-03-01', endDate: '2026-03-31' });
    expect(got.map((t) => t.id)).toEqual(['a']);
  });

  it('comparativo anual não perde 31/12', () => {
    const list = [tx('ny', 2025, 12, 31, 20), tx('j1', 2025, 1, 1, 8), tx('next', 2026, 1, 1, 8)];
    const got = filterTransactionsByDateRange(list, '2025-01-01', '2025-12-31');
    expect(got.map((t) => t.id).sort()).toEqual(['j1', 'ny']);
    const preset = getPeriodPreset('year_vs_previous', new Date(2026, 5, 15));
    expect(preset.periodA.endDate).toBe('2025-12-31');
  });

  it('janela de importação (dedup) usa a memória sem perder o último dia', async () => {
    const inMemory = [tx('last', 2026, 5, 31, 21), tx('first', 2026, 5, 1, 9), tx('out', 2026, 6, 1, 9)];
    const ref = new Date(2026, 5, 15);
    vi.setSystemTime(ref);
    const got = await loadTransactionsForImportWindow({
      userId: 'u1', startDate: '2026-05-01', endDate: '2026-05-31', inMemoryTransactions: inMemory,
    });
    vi.useRealTimers();
    expect(got.map((t) => t.id).sort()).toEqual(['first', 'last']);
    expect(getTransactionsForDateWindow).not.toHaveBeenCalled();
  });

  it('janela mais antiga que o carregado vai ao banco em vez de usar a memória', async () => {
    const inMemory = [tx('x', 2026, 5, 10)];
    await loadTransactionsForImportWindow({
      userId: 'u1', startDate: '2020-01-01', endDate: '2020-01-31', inMemoryTransactions: inMemory,
    });
    expect(getTransactionsForDateWindow).toHaveBeenCalledTimes(1);
  });
});

describe('lançamento com data futura volta depois de recarregar (C4)', () => {
  it('a janela de carga vai até o fim do mês daqui a 60 meses, não só até hoje', () => {
    const ref = new Date(2026, 11, 11);
    const { startDate, endDate } = getLoadWindow(ref, 18, 60);
    expect([startDate.getFullYear(), startDate.getMonth() + 1, startDate.getDate()]).toEqual([2025, 6, 1]);
    expect([endDate.getFullYear(), endDate.getMonth() + 1, endDate.getDate()]).toEqual([2031, 12, 31]);
    expect(getWindowForMonthsBack(18, ref).endDate.getTime()).toBe(endDate.getTime());
  });

  it('loadTransactionsForScope pede ao banco os meses à frente', async () => {
    await loadTransactionsForScope({ userId: 'u1', projectId: null, referenceDate: new Date(2026, 11, 11) });
    expect(getTransactionsForMonths).toHaveBeenCalledWith(
      expect.objectContaining({ monthsBack: 18, monthsAhead: 60 })
    );
  });
});

describe('datas: meses curtos', () => {
  it('addMonthsClamped nunca passa para o mês seguinte', () => {
    const d = addMonthsClamped(new Date(2026, 0, 31, 12), 1);
    expect([d.getMonth() + 1, d.getDate()]).toEqual([2, 28]);
    expect(addMonthsToYearMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(addMonthsToYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
  });
});
