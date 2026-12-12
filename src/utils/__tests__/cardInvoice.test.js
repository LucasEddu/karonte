import { describe, it, expect } from 'vitest';
import { getCardInvoiceStats, getCardClosingDate } from '../financeCalculations.js';
import { buildFinancialCalendarEvents } from '../financialCalendar.js';
import { buildInstallmentGroup } from '../installments.js';

const buy = (id, amount, y, m, d, hour = 12) => ({
  id, type: 'expense', amount, paymentMethod: 'card', cardId: 'c1', description: id,
  date: new Date(y, m - 1, d, hour).toISOString(),
});

describe('fatura do cartão: fechamento nos dias 29 a 31 (A8)', () => {
  const card = { id: 'c1', limit: 1000, closingDay: 31 };

  it('fechamento 31 em fevereiro fecha no dia 28, sem passar para março', () => {
    expect(getCardClosingDate(31, 2, 2026).getMonth()).toBe(1);
    expect(getCardClosingDate(31, 2, 2026).getDate()).toBe(28);
    expect(getCardClosingDate(31, 4, 2026).getDate()).toBe(30);
    expect(getCardClosingDate(29, 2, 2028).getDate()).toBe(29); // bissexto
  });

  it('compra de 1º de março cai na fatura de março, não na de fevereiro', () => {
    const txs = [buy('a', 100, 2026, 2, 20), buy('b', 50, 2026, 3, 1), buy('c', 70, 2026, 3, 31, 20)];
    expect(getCardInvoiceStats(card, txs, 2, 2026).invoiceAmount).toBe(100);
    expect(getCardInvoiceStats(card, txs, 3, 2026).invoiceAmount).toBe(120);
  });

  it('janeiro usa o fechamento de dezembro do ano anterior', () => {
    const txs = [buy('d', 40, 2025, 12, 10), buy('e', 60, 2025, 12, 31, 20), buy('f', 5, 2026, 1, 15)];
    const jan = getCardInvoiceStats({ ...card, closingDay: 15 }, txs, 1, 2026);
    expect(jan.invoiceAmount).toBe(65); // de 16/12 a 15/01; os 40 de 10/12 são da fatura de dezembro
  });

  it('a compra no próprio dia de fechamento entra naquela fatura', () => {
    const txs = [buy('f', 30, 2026, 4, 30, 23)];
    expect(getCardInvoiceStats(card, txs, 4, 2026).invoiceAmount).toBe(30);
  });
});

describe('fatura do cartão: parcelas futuras e limite', () => {
  const card = { id: 'c1', limit: 1000, closingDay: 10 };
  const installments = buildInstallmentGroup(
    { description: 'Sofá', amount: 100, type: 'expense', paymentMethod: 'card', cardId: 'c1' },
    { groupId: 'g', total: 5, current: 1, firstDate: new Date(2026, 0, 5, 12) }
  );

  it('cada fatura traz a parcela do seu mês', () => {
    expect(getCardInvoiceStats(card, installments, 1, 2026).invoiceAmount).toBe(100);
    expect(getCardInvoiceStats(card, installments, 3, 2026).invoiceAmount).toBe(100);
    expect(getCardInvoiceStats(card, installments, 6, 2026).invoiceAmount).toBe(0);
  });

  it('o limite disponível desconta as faturas seguintes (parcelas ainda por vir)', () => {
    const stats = getCardInvoiceStats(card, installments, 1, 2026);
    expect(stats.invoiceAmount).toBe(100);
    expect(stats.committedAmount).toBe(500);
    expect(stats.availableLimit).toBe(500);
    expect(stats.percentCommitted).toBe(50);
  });

  it('o calendário mostra o valor da fatura (antes era 0)', () => {
    const events = buildFinancialCalendarEvents({
      transactions: installments, creditCards: [{ ...card, name: 'Roxinho', dueDay: 20 }], month: 2, year: 2026,
    });
    const invoice = events.find((e) => e.type === 'card_invoice');
    expect(invoice.amount).toBe(100);
  });
});
