// Human sentence for a notification document. Never shows the internal type code.
const BY_TYPE = {
  invite: 'Você recebeu um convite',
  invite_accepted: 'Um convite seu foi aceito',
  invite_rejected: 'Um convite seu foi recusado',
  collaborator_joined: 'Uma pessoa entrou no projeto',
  subscription_detected: 'Encontramos uma possível assinatura',
  budget_alert: 'Um limite do orçamento precisa de atenção',
  task: 'Há uma novidade nas tarefas',
};
const clean = (v) => (typeof v === 'string' ? v.trim() : '');

export function notificationText(n = {}) {
  return clean(n.message) || clean(n.body) || clean(n.text) || clean(n.title) || BY_TYPE[n.type] || 'Você tem um aviso novo';
}

export function notificationTarget(n = {}) {
  if (n.type === 'subscription_detected') return '/planejar/assinaturas';
  if (n.type === 'budget_alert') return '/planejar/orcamento';
  if (n.type === 'task') return '/planejar/tarefas';
  return null;
}

export const badgeCount = (invites = [], notifications = []) => invites.length + notifications.filter((n) => !n.read).length;
export const badgeText = (count) => (count > 9 ? '9+' : String(count));
