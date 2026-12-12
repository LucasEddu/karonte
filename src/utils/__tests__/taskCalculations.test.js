import { describe, it, expect } from 'vitest';
import { resolveEditedPaidAmount, computeInitialPaidAmount } from '../taskCalculations.js';

describe('resolveEditedPaidAmount', () => {
  // 3x R$ 333,33 (meta 1000), pago R$ 500 = 1 parcela inteira + parte da segunda
  const base = {
    existingPaid: 500,
    existingMeta: 1000,
    existingParcelas: 3,
    newParcelas: 3,
    newParcelaValue: 333.33,
    newParcelasPagas: 1,
  };

  it('regressao: o calculo antigo sobrescrevia R$ 500 por R$ 333,33', () => {
    expect(computeInitialPaidAmount(3, 333.33, 1)).toBeCloseTo(333.33);
  });

  it('salvar sem mexer em parcelas pagas preserva o valor pago', () => {
    expect(resolveEditedPaidAmount(base)).toBeNull();
  });

  it('alterar parcelas pagas recalcula', () => {
    expect(resolveEditedPaidAmount({ ...base, newParcelasPagas: 2 })).toBeCloseTo(666.66);
  });

  it('zerar parcelas pagas zera o pago', () => {
    expect(resolveEditedPaidAmount({ ...base, newParcelasPagas: 0 })).toBe(0);
  });

  it('tarefa sem pagamento e sem alteracao nao grava nada', () => {
    expect(resolveEditedPaidAmount({ existingPaid: 0, existingMeta: 900, existingParcelas: 3, newParcelas: 3, newParcelaValue: 300, newParcelasPagas: 0 })).toBeNull();
  });
});
