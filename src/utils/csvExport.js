// Spreadsheets run a cell as a formula when it starts with one of these characters
// (including the full-width variants), even if the CSV field is quoted.
const FORMULA_START = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/;
const PLAIN_NUMBER = /^-?\d+(?:[.,]\d+)?$/;

export const escapeCsvCell = (value) => {
  const text = String(value ?? '');
  const safe = FORMULA_START.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Semicolon-separated CSV with BOM (opens correctly in Excel pt-BR). */
export const buildCsv = (headers, rows) =>
  '﻿' + [headers, ...rows].map((row) => row.map(escapeCsvCell).join(';')).join('\n');
