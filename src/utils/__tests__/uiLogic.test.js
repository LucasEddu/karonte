import { describe, it, expect } from 'vitest';
import { normalizeThemePref, resolveTheme } from '../theme.js';
import { notificationText, badgeCount, badgeText } from '../notificationText.js';
import { attentionItems, categoryBlock, limitState } from '../homeSummary.js';

describe('theme', () => {
  it('follows the system without a saved choice', () => {
    expect(normalizeThemePref(null)).toBe('system');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });
});

describe('notifications', () => {
  it('never shows the internal type', () => {
    expect(notificationText({ type: 'weird_code' })).toBe('Você tem um aviso novo');
    expect(notificationText({ type: 'x', message: 'Ana adicionou Mercado' })).toBe('Ana adicionou Mercado');
  });
  it('counts invites plus unread', () => {
    expect(badgeCount([{}], [{ read: true }, { read: false }])).toBe(2);
    expect(badgeText(12)).toBe('9+');
  });
});

describe('home summary', () => {
  const tx = (category, amount) => ({ type: 'expense', category, amount });
  it('keeps five categories and sums the rest as Outras', () => {
    const rows = categoryBlock(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((c, i) => tx(c, 70 - i * 10)), () => ({ limit: 0 }));
    expect(rows).toHaveLength(6);
    expect(rows[5]).toMatchObject({ name: 'Outras', spent: 30 });
  });
  it('classifies limits', () => {
    expect([limitState(79, 100), limitState(80, 100), limitState(100, 100), limitState(101, 100), limitState(5, 0)])
      .toEqual(['ok', 'warn', 'warn', 'over', 'none']);
  });
  it('lists at most five items and hides tasks in the personal space', () => {
    const categories = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => ({ name, spent: 20, limit: 10, state: 'over' }));
    expect(attentionItems({ categories })).toHaveLength(5);
    expect(attentionItems({ tasks: [{}] })).toEqual([]);
    expect(attentionItems({ tasks: [{}], hasProject: true })[0].to).toBe('/planejar/tarefas');
  });
});
