// What the interface shows per role (especificacao-menu.md 6.3). The real enforcement is firestore.rules.
export const ROLE_LABELS = { owner: 'Dono', manage: 'Gerente', add: 'Pode adicionar', view: 'Só ver' };
export const roleLabel = (role) => ROLE_LABELS[role] || ROLE_LABELS.view;

export function getCapabilities({ hasProject, role }) {
  // In the personal space the user owns everything; an unknown role in a project is read only.
  const r = hasProject ? (ROLE_LABELS[role] ? role : 'view') : 'owner';
  const writes = r !== 'view';
  const manages = r === 'owner' || r === 'manage';
  return {
    role: r,
    canAdd: writes,
    canEditTransactions: writes,
    canDelete: manages,
    canEditTasks: writes,
    canEditSubscriptions: manages,
    canEditBudgets: manages,
    canEditCategories: r === 'owner',
    canManageProject: r === 'owner',
    canLeaveProject: Boolean(hasProject) && r !== 'owner',
    canSaveScenario: writes,
    canUseAssistant: writes,
  };
}
