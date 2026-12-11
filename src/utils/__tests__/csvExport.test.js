import { describe, it, expect } from 'vitest';
import { escapeCsvCell, buildCsv } from '../csvExport.js';

describe('escapeCsvCell', () => {
  it.each([
    '=HYPERLINK("http://evil.example";"x")',
    '+1+1',
    '-2+3',
    '@SUM(A1:A2)',
    '  =1+1',
    '\t=1+1',
    '\r=1+1',
    '\n=1+1',
    '＝1+1',
  ])('neutraliza fórmula: %j', (payload) => {
    expect(escapeCsvCell(payload).startsWith(`"'`)).toBe(true);
  });

  it('mantém texto comum e números sem prefixo', () => {
    expect(escapeCsvCell('Mercado')).toBe('"Mercado"');
    expect(escapeCsvCell('1234,56')).toBe('"1234,56"');
    expect(escapeCsvCell('-50,00')).toBe('"-50,00"');
  });

  it('duplica aspas e trata vazio', () => {
    expect(escapeCsvCell('TV 50" nova')).toBe('"TV 50"" nova"');
    expect(escapeCsvCell(undefined)).toBe('""');
    expect(escapeCsvCell(null)).toBe('""');
  });
});

describe('buildCsv', () => {
  it('coloca aspas em todos os campos e não deixa separador criar nova célula', () => {
    const csv = buildCsv(['Data', 'Descrição'], [['01/01/2026', 'a;=1+1\n=2+2']]);
    expect(csv).toBe('﻿"Data";"Descrição"\n"01/01/2026";"a;=1+1\n=2+2"');
  });
});
