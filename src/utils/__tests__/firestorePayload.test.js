import { describe, it, expect } from 'vitest';
import { stripUndefined } from '../firestorePayload.js';

describe('stripUndefined', () => {
  it('remove campos undefined e mantem null, 0, false e string vazia', () => {
    const result = stripUndefined({
      source: undefined,
      importBatchId: undefined,
      cardId: null,
      amount: 0,
      isRecurring: false,
      description: '',
    });
    expect(result).toEqual({ cardId: null, amount: 0, isRecurring: false, description: '' });
    expect('source' in result).toBe(false);
  });

  it('simula a edicao de lancamento manual (sem campos de importacao)', () => {
    const existing = { id: 'a', description: 'Mercado' };
    const payload = stripUndefined({
      description: 'Mercado 2',
      source: existing.source,
      importBatchId: existing.importBatchId,
      importedAt: existing.importedAt,
      rawDescription: existing.rawDescription,
      duplicateHash: existing.duplicateHash,
    });
    expect(Object.values(payload).includes(undefined)).toBe(false);
    expect(payload).toEqual({ description: 'Mercado 2' });
  });

  it('aceita entrada nula', () => {
    expect(stripUndefined(null)).toEqual({});
  });
});
