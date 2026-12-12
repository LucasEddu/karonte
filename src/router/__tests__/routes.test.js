import { describe, it, expect } from 'vitest';
import {
  DESTINATIONS, ROUTES, parseHash, buildHash, resolveRoute, tabsFor, shouldReplace,
  documentTitle, headingFor, shiftMonth,
} from '../routes.js';

const personal = { hasProject: false, isFamily: false, canAdd: true, canEditCategories: true };
const viewer = { hasProject: true, isFamily: false, canAdd: false, canEditCategories: false };
const family = { hasProject: true, isFamily: true, canAdd: true, canEditCategories: true };

describe('hash', () => {
  it('reads path and month', () => {
    expect(parseHash('#/planejar/assinaturas?m=2025-03')).toEqual({ path: '/planejar/assinaturas', month: { year: 2025, month: 3 } });
    expect(parseHash('')).toEqual({ path: '', month: null });
    expect(parseHash('#/inicio?m=2025-13').month).toBeNull();
  });
  it('omits the current month and keeps others', () => {
    const now = new Date(2026, 11, 12);
    expect(buildHash('/inicio', { month: 12, year: 2026 }, now)).toBe('#/inicio');
    expect(buildHash('/inicio', { month: 1, year: 2020 }, now)).toBe('#/inicio?m=2020-01');
  });
  it('never carries a project id', () => {
    ROUTES.forEach((r) => expect(r.path).not.toContain(':'));
  });
  it('shifts months across years without limit', () => {
    expect(shiftMonth({ month: 1, year: 2026 }, -1)).toEqual({ month: 12, year: 2025 });
    expect(shiftMonth({ month: 12, year: 2030 }, 1)).toEqual({ month: 1, year: 2031 });
  });
});

describe('resolveRoute', () => {
  it('sends unknown or empty paths home without a notice', () => {
    for (const p of ['', '/xyz']) {
      expect(resolveRoute(p, personal)).toMatchObject({ redirect: true, unavailable: false, route: { path: '/inicio' } });
    }
  });
  it('redirects group aliases', () => {
    expect(resolveRoute('/planejar', personal).route.path).toBe('/planejar/orcamento');
    expect(resolveRoute('/analises', personal).route.path).toBe('/analises/previsao');
    expect(resolveRoute('/importar', personal).route.path).toBe('/importar/extrato');
  });
  it.each([
    ['/planejar/tarefas', personal, '/planejar/orcamento'],
    ['/inicio/familia', personal, '/inicio'],
    ['/projeto', personal, '/inicio'],
    ['/importar', viewer, '/lancamentos'],
    ['/conta/categorias', viewer, '/conta'],
  ])('%s unavailable goes to %s', (path, ctx, to) => {
    expect(resolveRoute(path, ctx)).toMatchObject({ unavailable: true, route: { path: to } });
  });
});

describe('navigation', () => {
  it('has exactly four destinations', () => {
    expect(DESTINATIONS.map((d) => d.label)).toEqual(['Início', 'Lançamentos', 'Planejar', 'Análises']);
  });
  it('shows tabs according to context', () => {
    const labels = (dest, ctx) => tabsFor(dest, ctx).map((r) => r.tab);
    expect(labels('planejar', personal)).toEqual(['Orçamento', 'Cartões', 'Assinaturas']);
    expect(labels('planejar', family)).toContain('Tarefas');
    expect(labels('inicio', personal)).toEqual(['Resumo']);
    expect(labels('inicio', family)).toEqual(['Resumo', 'Família']);
  });
  it('replaces on tab change and pushes on destination change', () => {
    expect(shouldReplace('/planejar/orcamento', '/planejar/assinaturas')).toBe(true);
    expect(shouldReplace('/inicio', '/planejar/orcamento')).toBe(false);
    expect(shouldReplace('/lancamentos', '/importar/extrato')).toBe(false);
    expect(shouldReplace('/importar/extrato', '/importar/historico')).toBe(true);
    expect(shouldReplace('/inicio', '/inicio')).toBe(true);
  });
  it('builds title and heading', () => {
    const { route } = resolveRoute('/planejar/orcamento', personal);
    expect(documentTitle(route)).toBe('Orçamento, Planejar | Karonte');
    expect(headingFor(route)).toBe('Planejar');
    expect(headingFor(resolveRoute('/conta', personal).route)).toBe('Minha conta');
  });
});
