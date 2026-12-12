import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls = [];
const reauth = vi.fn(async () => { calls.push('reauth'); });
const update = vi.fn(async () => { calls.push('update'); });

vi.mock('../../config/firebase', () => ({ auth: {}, db: {} }));
vi.mock('firebase/firestore', () => ({}));
vi.mock('firebase/auth', () => ({
  EmailAuthProvider: { credential: (email, password) => ({ email, password }) },
  reauthenticateWithCredential: (...args) => reauth(...args),
  updatePassword: (...args) => update(...args),
}));

const { changePasswordWithCurrent } = await import('../authService.js');
const user = { email: 'a@exemplo.test' };

describe('changePasswordWithCurrent', () => {
  beforeEach(() => { calls.length = 0; vi.clearAllMocks(); });

  it('reauthenticates before updating', async () => {
    await changePasswordWithCurrent(user, 'atual', 'novasenha1');
    expect(calls).toEqual(['reauth', 'update']);
    expect(reauth).toHaveBeenCalledWith(user, { email: user.email, password: 'atual' });
  });

  it('does not update when the current password is wrong', async () => {
    reauth.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/invalid-credential' }));
    await expect(changePasswordWithCurrent(user, 'errada', 'novasenha1')).rejects.toMatchObject({ code: 'auth/invalid-credential' });
    expect(update).not.toHaveBeenCalled();
  });
});
