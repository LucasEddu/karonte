import { describe, it, expect, vi } from 'vitest';
import { shouldResetSession, resetSession } from '../sessionReset.js';
import { canSubmitPasswordChange, passwordChangeError } from '../passwordChange.js';

describe('session reset', () => {
  it('reloads on logout or user swap only', () => {
    expect(shouldResetSession('a', null, false)).toBe(true);
    expect(shouldResetSession('a', 'b', false)).toBe(true);
    expect(shouldResetSession('a', 'a', false)).toBe(false);
    expect(shouldResetSession(null, 'b', false)).toBe(false);
    expect(shouldResetSession('a', null, true)).toBe(false);
  });
  it('clears the app keys and drops the route', () => {
    const store = { karonte_project_a: 'p1', other: 'x', removeItem(k) { delete this[k]; } };
    Object.defineProperty(store, 'removeItem', { enumerable: false });
    const replace = vi.fn();
    resetSession({ sessionStorage: store, location: { pathname: '/', search: '', replace } });
    expect(Object.keys(store)).toEqual(['other']);
    expect(replace).toHaveBeenCalledWith('/');
  });
});

describe('password change', () => {
  it('requires the current password and 8 characters', () => {
    expect(canSubmitPasswordChange('', '12345678', '12345678')).toBe(false);
    expect(canSubmitPasswordChange('old', '1234567', '1234567')).toBe(false);
    expect(canSubmitPasswordChange('old', '12345678', '12345679')).toBe(false);
    expect(canSubmitPasswordChange('old', '12345678', '12345678')).toBe(true);
  });
  it('says when the current password is wrong', () => {
    expect(passwordChangeError({ code: 'auth/invalid-credential' })).toBe('Senha atual incorreta.');
    expect(passwordChangeError({ code: 'auth/wrong-password' })).toBe('Senha atual incorreta.');
  });
});
