import { describe, it, expect } from 'vitest';
import { getCapabilities, roleLabel } from '../permissions.js';

const caps = (role) => getCapabilities({ hasProject: true, role });

describe('capabilities per role', () => {
  it.each([
    //      role      add    delete tasks  subs   budgets cats   manage leave  scenario
    ['owner', [true, true, true, true, true, true, true, false, true]],
    ['manage', [true, true, true, true, true, false, false, true, true]],
    ['add', [true, false, true, false, false, false, false, true, true]],
    ['view', [false, false, false, false, false, false, false, true, false]],
  ])('%s follows table 6.3', (role, expected) => {
    const c = caps(role);
    expect([c.canAdd, c.canDelete, c.canEditTasks, c.canEditSubscriptions, c.canEditBudgets,
      c.canEditCategories, c.canManageProject, c.canLeaveProject, c.canSaveScenario]).toEqual(expected);
  });
  it('treats the personal space as owner with nothing to leave', () => {
    const c = getCapabilities({ hasProject: false, role: null });
    expect(c).toMatchObject({ role: 'owner', canDelete: true, canEditCategories: true, canLeaveProject: false });
  });
  it('treats an unknown role as read only', () => {
    expect(caps(null).canAdd).toBe(false);
    expect(roleLabel('manage')).toBe('Gerente');
  });
});
