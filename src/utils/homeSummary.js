// Pure data for the "Início" blocks (especificacao-menu.md section 7).
import { formatMoney } from './money.js';
import { getCardInvoiceStats, getTransactionCategoryLabel } from './financeCalculations.js';

const DAY = 86400000;

export const limitState = (spent, limit) => {
  if (!(limit > 0)) return 'none';
  const pct = (spent / limit) * 100;
  if (pct > 100) return 'over';
  return pct >= 80 ? 'warn' : 'ok';
};

/** Up to 5 categories by spend, the rest summed as "Outras". */
export function categoryBlock(transactions, getBudgetInfo) {
  const totals = new Map();
  transactions.filter((t) => t.type === 'expense').forEach((t) => {
    const name = getTransactionCategoryLabel(t);
    totals.set(name, (totals.get(name) || 0) + Number(t.amount || 0));
  });
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((acc, [, v]) => acc + v, 0);
  const rows = sorted.slice(0, 5).map(([name, spent]) => {
    const limit = Number(getBudgetInfo(name, spent)?.limit) || 0;
    const state = limitState(spent, limit);
    const percent = limit > 0 ? Math.round((spent / limit) * 100) : Math.round((spent / total) * 100);
    return { name, spent, limit, state, percent };
  });
  const rest = sorted.slice(5).reduce((acc, [, v]) => acc + v, 0);
  if (rest > 0) rows.push({ name: 'Outras', spent: rest, limit: 0, state: 'none', percent: Math.round((rest / total) * 100) });
  return rows;
}

function nextDue(dueDay, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const at = (offset) => {
    const last = new Date(today.getFullYear(), today.getMonth() + offset + 1, 0).getDate();
    return new Date(today.getFullYear(), today.getMonth() + offset, Math.min(dueDay, last));
  };
  const date = at(0) >= today ? at(0) : at(1);
  return { date, days: Math.round((date - today) / DAY) };
}

/**
 * "Precisa de atenção": over limit, card bill due within 7 days, open tasks, pending
 * subscriptions and invites. Most urgent first, at most 5.
 */
export function attentionItems({
  categories = [], creditCards = [], transactions = [], tasks = [], invites = [],
  pendingSubscriptions = 0, hasProject = false, now = new Date(),
}) {
  const items = [];
  categories.filter((c) => c.state === 'over').forEach((c) => items.push({
    id: `over-${c.name}`, kind: 'over', icon: 'alert', to: '/planejar/orcamento',
    text: `${c.name} passou do limite em R$ ${formatMoney(c.spent - c.limit)}`,
  }));
  creditCards.forEach((card) => {
    const dueDay = Number(card.dueDay) || 1;
    const { date, days } = nextDue(dueDay, now);
    if (days > 7) return;
    // The bill due on `date` closed in the same month, or in the previous one when it closes after the due day.
    const offset = (Number(card.closingDay) || 5) < dueDay ? 0 : -1;
    const ref = new Date(date.getFullYear(), date.getMonth() + offset, 1);
    if (!(getCardInvoiceStats(card, transactions, ref.getMonth() + 1, ref.getFullYear()).invoiceAmount > 0)) return;
    const when = days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`;
    items.push({ id: `card-${card.id}`, kind: 'warn', icon: 'card', to: '/planejar/cartoes', text: `Fatura do cartão ${card.name} vence ${when}` });
  });
  const openTasks = hasProject ? tasks.filter((t) => !t.completed).length : 0;
  if (openTasks) items.push({
    id: 'tasks', kind: 'info', icon: 'task', to: '/planejar/tarefas',
    text: openTasks === 1 ? '1 tarefa pendente' : `${openTasks} tarefas pendentes`,
  });
  if (pendingSubscriptions) items.push({
    id: 'subs', kind: 'info', icon: 'repeat', to: '/planejar/assinaturas',
    text: pendingSubscriptions === 1 ? '1 assinatura nova para confirmar' : `${pendingSubscriptions} assinaturas novas para confirmar`,
  });
  if (invites.length) items.push({
    id: 'invites', kind: 'info', icon: 'users', to: null,
    text: invites.length === 1 ? '1 convite esperando resposta' : `${invites.length} convites esperando resposta`,
  });
  return items.slice(0, 5);
}
