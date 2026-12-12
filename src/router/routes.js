// Route table (hash routes). The URL says *where* in the UI, never *whose* data (no project id).
export const DESTINATIONS = [
  { key: 'inicio', label: 'Início', icon: 'home', path: '/inicio' },
  { key: 'lancamentos', label: 'Lançamentos', icon: 'list', path: '/lancamentos' },
  { key: 'planejar', label: 'Planejar', icon: 'plan', path: '/planejar/orcamento' },
  { key: 'analises', label: 'Análises', icon: 'chart', path: '/analises/previsao' },
];

// dest: highlighted destination; tab: label in the tab strip; month: shows the month control.
export const ROUTES = [
  { path: '/inicio', view: 'hub', dest: 'inicio', tab: 'Resumo', title: 'Resumo', month: true },
  { path: '/inicio/familia', view: 'family', dest: 'inicio', tab: 'Família', title: 'Família', month: true, when: (c) => c.isFamily },
  { path: '/lancamentos', view: 'transactions', dest: 'lancamentos', tab: 'Lista', title: 'Lista', month: true },
  { path: '/lancamentos/calendario', view: 'calendar', dest: 'lancamentos', tab: 'Calendário', title: 'Calendário', month: true },
  { path: '/planejar/orcamento', view: 'budgets', dest: 'planejar', tab: 'Orçamento', title: 'Orçamento', month: true },
  { path: '/planejar/cartoes', view: 'cards', dest: 'planejar', tab: 'Cartões', title: 'Cartões' },
  { path: '/planejar/assinaturas', view: 'subscriptions', dest: 'planejar', tab: 'Assinaturas', title: 'Assinaturas' },
  { path: '/planejar/tarefas', view: 'tasks', dest: 'planejar', tab: 'Tarefas', title: 'Tarefas', when: (c) => c.hasProject },
  { path: '/analises/previsao', view: 'cashflow', dest: 'analises', tab: 'Previsão', title: 'Previsão' },
  { path: '/analises/comparar', view: 'comparison', dest: 'analises', tab: 'Comparar', title: 'Comparar', month: true },
  { path: '/analises/alertas', view: 'leaks', dest: 'analises', tab: 'Alertas', title: 'Alertas', month: true },
  { path: '/analises/simulador', view: 'simulator', dest: 'analises', tab: 'Simulador', title: 'Simulador' },
  { path: '/atividade', view: 'activity', title: 'Atividade', back: '/inicio' },
  { path: '/importar/extrato', view: 'import', importTab: 'statement', dest: 'lancamentos', title: 'Importar arquivo', back: '/lancamentos', when: (c) => c.canAdd },
  { path: '/importar/nota', view: 'import', importTab: 'invoice', dest: 'lancamentos', title: 'Importar arquivo', back: '/lancamentos', when: (c) => c.canAdd },
  { path: '/importar/historico', view: 'import', importTab: 'history', dest: 'lancamentos', title: 'Importar arquivo', back: '/lancamentos', when: (c) => c.canAdd },
  { path: '/projeto', view: 'project', title: 'Projeto e pessoas', back: '/inicio', when: (c) => c.hasProject },
  { path: '/conta', view: 'account', title: 'Minha conta', back: '/inicio' },
  { path: '/conta/categorias', view: 'categories', title: 'Categorias', back: '/conta', when: (c) => c.canEditCategories },
];

const ALIASES = { '/planejar': '/planejar/orcamento', '/analises': '/analises/previsao', '/importar': '/importar/extrato' };

export const HOME = '/inicio';

export const findRoute = (path) => ROUTES.find((r) => r.path === path) || null;
export const isVisible = (route, ctx) => !route.when || Boolean(route.when(ctx));

/** Tabs of a destination that exist in this context (hidden tabs are not rendered). */
export const tabsFor = (dest, ctx) => ROUTES.filter((r) => r.dest === dest && r.tab && isVisible(r, ctx));

/** `#/path?m=2026-12` -> { path, month: {month, year} | null } */
export function parseHash(hash) {
  const [rawPath = '', query = ''] = String(hash || '').replace(/^#/, '').split('?');
  const path = rawPath.replace(/\/+$/, '') || '';
  const match = /(?:^|&)m=(\d{4})-(\d{2})(?:&|$)/.exec(query);
  const month = match && +match[2] >= 1 && +match[2] <= 12 ? { year: +match[1], month: +match[2] } : null;
  return { path, month };
}

/** The current month is the default and is left out of the URL. */
export function buildHash(path, period, now = new Date()) {
  const isCurrent = !period || (period.month === now.getMonth() + 1 && period.year === now.getFullYear());
  return `#${path}${isCurrent ? '' : `?m=${period.year}-${String(period.month).padStart(2, '0')}`}`;
}

/**
 * Where a requested path ends up. `redirect` means the URL must be replaced;
 * `unavailable` means the route exists but not in this context (show a notice).
 */
export function resolveRoute(path, ctx) {
  const target = ALIASES[path] || path;
  const route = findRoute(target);
  if (!route) return { route: findRoute(HOME), redirect: true, unavailable: false };
  if (isVisible(route, ctx)) return { route, redirect: target !== path, unavailable: false };
  const fallback = (route.dest && !route.path.startsWith('/importar') && tabsFor(route.dest, ctx)[0])
    || (route.back && findRoute(route.back))
    || findRoute(HOME);
  return { route: isVisible(fallback, ctx) ? fallback : findRoute(HOME), redirect: true, unavailable: true };
}

/** D3: changing destination adds a history entry; changing tab or month replaces it. */
export function shouldReplace(fromPath, toPath) {
  const from = findRoute(fromPath);
  const to = findRoute(toPath);
  if (!from || !to) return false;
  if (fromPath === toPath) return true;
  if (fromPath.startsWith('/importar/') && toPath.startsWith('/importar/')) return true;
  if (fromPath.startsWith('/importar/') || toPath.startsWith('/importar/')) return false;
  return Boolean(from.tab && to.tab && from.dest === to.dest);
}

export function documentTitle(route) {
  const dest = DESTINATIONS.find((d) => d.key === route.dest);
  const parts = route.tab && dest ? `${route.title}, ${dest.label}` : route.title;
  return `${parts} | Karonte`;
}

/** h1: the destination name on tabbed screens, the screen name elsewhere. */
export function headingFor(route) {
  return route.tab ? DESTINATIONS.find((d) => d.key === route.dest).label : route.title;
}

export function shiftMonth({ month, year }, delta) {
  const d = new Date(year, month - 1 + delta, 1);
  return { month: d.getMonth() + 1, year: d.getFullYear() };
}

/**
 * How a navigation is written to history. From a layer, the layer's own entry (already
 * pushed) becomes the new screen: it replaces, but counts as one step deeper.
 */
export function historyEntry({ onLayer, replace, depth }) {
  if (onLayer) return { method: 'replaceState', depth: depth + 1 };
  return replace ? { method: 'replaceState', depth } : { method: 'pushState', depth: depth + 1 };
}
